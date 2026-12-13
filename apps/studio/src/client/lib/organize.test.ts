import { describe, expect, test } from "bun:test";
import type { CategoryOverview, OrganizeOperation, OrganizeResult } from "@/api/types";
import { OrganizeQueue, overviewAfter, pageAfter } from "./organize";

const applied: OrganizeResult = { status: "applied", commit: "c", categories: [] };
const move = (ids: string[], category: string | null): OrganizeOperation => ({
  type: "movePosts",
  ids,
  category,
});

/** A queue whose requests resolve when the test says so. */
function harness(confirmAnswer = true) {
  const sent: { operations: readonly OrganizeOperation[]; confirmed: boolean }[] = [];
  const replies: ((result: OrganizeResult) => void)[] = [];
  const log: string[] = [];
  const queue = new OrganizeQueue({
    send: (operations, confirmVisibility) => {
      sent.push({ operations, confirmed: confirmVisibility });
      return new Promise((resolve) => replies.push(resolve));
    },
    confirm: async () => {
      log.push("confirm");
      return confirmAnswer;
    },
    show: (operations) => log.push(`show ${operations.length}`),
    refresh: () => log.push("refresh"),
    fail: () => log.push("fail"),
  });
  const reply = async (result: OrganizeResult) => {
    replies.shift()?.(result);
    // Let the queue take the next step.
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  return { queue, sent, reply, log };
}

describe("organize queue", () => {
  test("one request at a time; what comes meanwhile goes in the next one; refresh at the end", async () => {
    const { queue, sent, reply, log } = harness();
    queue.enqueue([move(["a"], "x")]);
    queue.enqueue([move(["b"], "x")]);
    queue.enqueue([move(["c"], null)]);
    expect(queue.status()).toBe("syncing");
    expect(sent.map((s) => s.operations.length)).toEqual([1]);
    await reply(applied);
    expect(sent.map((s) => s.operations.length)).toEqual([1, 2]);
    await reply(applied);
    expect(queue.status()).toBe("idle");
    expect(log).toEqual(["show 1", "show 1", "show 1", "refresh"]);
  });

  test("a confirmation resends the same batch; declining drops what waits and refreshes", async () => {
    const confirmed = harness(true);
    confirmed.queue.enqueue([move(["a"], "private")]);
    await confirmed.reply({
      status: "confirm",
      impact: { hidden: [], shown: [], referencing: [] },
    });
    expect(confirmed.sent.map((s) => s.confirmed)).toEqual([false, true]);
    await confirmed.reply(applied);
    expect(confirmed.queue.status()).toBe("idle");

    const declined = harness(false);
    const first = declined.queue.enqueue([move(["a"], "private")]);
    const second = declined.queue.enqueue([move(["b"], "x")]);
    await declined.reply({ status: "confirm", impact: { hidden: [], shown: [], referencing: [] } });
    expect(declined.sent).toHaveLength(1);
    expect(declined.queue.status()).toBe("idle");
    expect(declined.log.at(-1)).toBe("refresh");
    expect([await first, await second]).toEqual([false, false]);
  });
});

describe("optimistic results", () => {
  const overview: CategoryOverview = {
    categories: [
      { id: "tech", slug: "tech", name: "技术", parent: null, private: false },
      { id: "go", slug: "go", name: "Go", parent: "tech", private: false },
      { id: "life", slug: "life", name: "生活", parent: null, private: true },
    ],
    counts: { tech: 1, go: 1 },
    uncategorized: 1,
    total: 3,
  };

  test("counts follow moved posts; a new category exists at once", () => {
    const where: Record<string, string | null> = { a: "tech", b: null };
    const after = overviewAfter(
      overview,
      [
        { type: "createCategory", id: "new", name: "新", slug: "new", parent: null, index: 0 },
        move(["a", "b", "unknown"], "new"),
      ],
      (id) => where[id],
    );
    expect(after.counts).toEqual({ tech: 0, go: 1, new: 2 });
    expect(after.uncategorized).toBe(0);
    expect(after.categories[0]?.id).toBe("new");
  });

  test("a filtered list loses posts moved out of its category, subcategories counting as in", () => {
    const post = (id: string, category: string | null) => ({ id, category, private: false });
    const page = { items: [post("a", "tech"), post("b", "go"), post("c", "go")], total: 3 };
    const after = pageAfter(
      page,
      "tech",
      overview.categories,
      [move(["a"], "life"), move(["b"], "tech")],
      "none",
    );
    expect(after).toEqual({ items: [post("b", "tech"), post("c", "go")], total: 2 });
    const everything = pageAfter(
      page,
      undefined,
      overview.categories,
      [move(["a"], "life")],
      "none",
    );
    expect(everything.items[0]).toEqual({ id: "a", category: "life", private: true });
  });
});
