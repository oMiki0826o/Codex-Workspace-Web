import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rememberModel, restoreModel, rememberEffort, restoreEffort} from '../src/components/modelPreference.ts';

test('reload restores an available model until the user selects default', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem:key=>data.get(key), setItem:(key,id)=>data.set(key,id), removeItem:key=>data.delete(key)
  }});
  const models = [{id:'a'}, {id:'b'}];
  assert.equal(restoreModel(models), '');
  rememberModel('b');
  assert.equal(restoreModel(models), 'b');
  assert.equal(restoreModel([{id:'a'}]), '');
  rememberModel('');
  assert.equal(restoreModel(models), '');
  Object.defineProperty(globalThis, 'localStorage', {get(){throw Error('blocked')}});
  rememberModel('b');
  assert.equal(restoreModel(models), '');
});

test('reasoning preference follows the actual model, including the CLI default', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem:key=>data.get(key), setItem:(key,id)=>data.set(key,id), removeItem:key=>data.delete(key)
  }});
  const a={id:'a', reasoningEfforts:['low','high']};
  const b={id:'b', reasoningEfforts:['low','high']};
  rememberModel('a');
  rememberEffort('a','high');
  const models=[a,b];
  assert.equal(restoreEffort(models.find(m=>m.id===restoreModel(models))), 'high');
  assert.equal(restoreEffort(b), '');
  rememberEffort('b','low');
  rememberModel('');
  assert.equal(restoreEffort(a), 'high');
  assert.equal(restoreEffort({...a, reasoningEfforts:['low']}), '');
  assert.equal(restoreEffort(undefined), '');
  rememberEffort('a','');
  assert.equal(restoreEffort(a), '');
  assert.equal(restoreEffort(b), 'low');
  Object.defineProperty(globalThis, 'localStorage', {get(){throw Error('blocked')}});
  rememberEffort('a','low');
  assert.equal(restoreEffort(a), '');
});
