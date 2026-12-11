import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeContentMetadata } from '../lib/content-metadata.mjs';

test('normalizes movie and series detail metadata for storage',()=>{
  const result=normalizeContentMetadata({runtimeMinutes:'126',ageRating:'pg-13',originalLanguage:'EN',productionCountry:'ng',director:'A. Director',castNames:'Actor One, Actor Two, Actor One',trailerVideoId:'dQw4w9WgXcQ',posterUrl:'https://image.tmdb.org/t/p/w500/poster.jpg',backdropUrl:'https://image.tmdb.org/t/p/original/backdrop.jpg'});
  assert.equal(result.ok,true);
  assert.deepEqual(result.metadata,{posterUrl:'https://image.tmdb.org/t/p/w500/poster.jpg',backdropUrl:'https://image.tmdb.org/t/p/original/backdrop.jpg',originalLanguage:'en',productionCountry:'NG',runtimeSeconds:7560,ageRating:'PG-13',director:'A. Director',castNames:'Actor One, Actor Two',trailerVideoId:'dQw4w9WgXcQ'});
});

test('rejects unsafe image hosts and malformed trailer identifiers',()=>{
  assert.match(normalizeContentMetadata({backdropUrl:'http://example.com/image.jpg'}).error,/approved image host/);
  assert.match(normalizeContentMetadata({trailerVideoId:'https://youtube.com/watch?v=123'}).error,/11-character/);
});

test('rejects malformed locale and out-of-range runtime values',()=>{
  assert.match(normalizeContentMetadata({runtimeMinutes:'0'}).error,/Runtime/);
  assert.match(normalizeContentMetadata({productionCountry:'NGA'}).error,/two-letter/);
  assert.match(normalizeContentMetadata({originalLanguage:'English'}).error,/language code/);
});
