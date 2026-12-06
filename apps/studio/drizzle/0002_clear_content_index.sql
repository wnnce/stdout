-- Summaries now carry the posts each file references (Design 03). The table is a pure cache
-- keyed by blob sha, so old rows would never be rebuilt: drop them and let listings refill it.
DELETE FROM `content_index`;
