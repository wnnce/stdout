-- Post drafts now store what listings show of them (`summary`), so a listing never reads the
-- documents. Fill it in for the drafts saved before: the same fields `PostService` stores.
UPDATE `drafts` SET `summary` = json_object(
  'id', `data` -> '$.id',
  'slug', `data` -> '$.slug',
  'title', `data` -> '$.title',
  'tags', `data` -> '$.tags',
  'publishedAt', `data` -> '$.publishedAt',
  'pinned', `data` -> '$.pinned',
  'encryption', `data` -> '$.encryption'
) WHERE `key` >= 'post:' AND `key` < 'post;';
