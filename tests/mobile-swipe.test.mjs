import {getEventListeners} from 'node:events';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bindSettingsPull,getSwipeAction} from '../src/lib/mobile-swipe.mjs';
test('only right swipes open conversations',()=>{
 assert.equal(getSwipeAction({startX:140,startY:210,endX:275,endY:224,elapsedMs:240,width:390}),'conversations');
 assert.equal(getSwipeAction({startX:275,startY:210,endX:130,endY:224,elapsedMs:240,width:390}),null);
});
test('vertical, short and input gestures are ignored',()=>{
 assert.equal(getSwipeAction({startX:150,startY:170,endX:175,endY:370,elapsedMs:350,width:390}),null);
 assert.equal(getSwipeAction({startX:80,startY:170,endX:140,endY:180,elapsedMs:250,width:390}),null);
 assert.equal(getSwipeAction({startX:120,startY:200,endX:250,endY:202,elapsedMs:200,width:390,protectedTarget:true}),null);
});

test('chat accepts rightward gestures starting on the left edge',()=>{
 for(const startX of [0,1,8,21])assert.equal(getSwipeAction({startX,startY:170,endX:190,endY:180,elapsedMs:250,width:390}),'conversations');
});

test('model sheet only listens for pulls on the header, never on the list parent',()=>{
 const header=new EventTarget();
 const panel=Object.assign(new EventTarget(),{dataset:{panel:'model'},querySelector:selector=>selector==='.modal-title'?header:null});
 const unbind=bindSettingsPull(panel,()=>{});
 assert.equal(getEventListeners(panel,'touchmove').length,0);
 assert.equal(getEventListeners(header,'touchmove').length,1);
 unbind();
 assert.equal(getEventListeners(header,'touchmove').length,0);
});
