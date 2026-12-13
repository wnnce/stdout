-- Post summaries now carry their category. The table is a pure cache keyed by blob sha, so old
-- rows would never be rebuilt: drop them and let listings refill it.
DELETE FROM `content_index`;
