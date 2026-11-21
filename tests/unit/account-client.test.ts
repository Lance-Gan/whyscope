import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AccountError, parseAuthStatus, parseHistory, parsePrincipal } from '../../apps/web/src/account-client.ts';
const principal={kind:'account',ownerId:'owner-11111111-1111-1111-1111-111111111111',expiresAt:'2030-01-01T00:00:00.000Z',displayName:'Authored test identity'};
const auth={principal,google:{configured:true,clientId:'123456-local-test.apps.googleusercontent.com'},guestAvailable:true};
test('authentication metadata accepts the same bounded public client identifier as the server without accepting credential fields',()=>{
 assert.deepEqual(parseAuthStatus(auth),auth);
 assert.equal(parseAuthStatus({...auth,google:{configured:false,clientId:null}}).google.configured,false);
 for(const value of [{...auth,credential:'authored-secret'}, {...auth,google:{configured:true,clientId:'https://untrusted.invalid/client'}}, {...auth,principal:{...principal,token:'authored-token'}}, {...auth,google:{configured:false,clientId:auth.google.clientId}}])assert.throws(()=>parseAuthStatus(value),AccountError);
});
test('principal metadata rejects invalid owner, kind, expiry and oversized display text',()=>{
 assert.equal(parsePrincipal(null),null);
 for(const value of [{...principal,ownerId:'../other'}, {...principal,kind:'organization'}, {...principal,expiresAt:'not-a-time'}, {...principal,displayName:'x'.repeat(121)}])assert.throws(()=>parsePrincipal(value),AccountError);
});
const row={id:'case-history-local',revision:1,title:'Authored HTTP 500',createdAt:'2030-01-01T00:00:00.000Z',updatedAt:'2030-01-01T00:00:00.000Z',savedAt:null,status:'open',epistemicState:'simulated',sourceKinds:['fixture'],evidenceCount:3};
test('history accepts bounded metadata and preserves unknown save time instead of inventing it',()=>{
 assert.deepEqual(parseHistory({items:[row],nextCursor:null}),{items:[row],nextCursor:null});
});
test('history rejects duplicated rows, private fields, malformed provenance and unbounded cursors',()=>{
 for(const value of [{items:[row,row],nextCursor:null},{items:[{...row,content:'private raw capture'}],nextCursor:null},{items:[{...row,epistemicState:'verified'}],nextCursor:null},{items:[{...row,sourceKinds:['credential']}],nextCursor:null},{items:[row],nextCursor:'x'.repeat(4097)},{items:[row],nextCursor:null,ownerId:principal.ownerId}])assert.throws(()=>parseHistory(value),AccountError);
});
