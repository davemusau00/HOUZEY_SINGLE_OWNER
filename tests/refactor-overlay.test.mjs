import test from 'node:test';
import assert from 'node:assert/strict';
import { marker, isOverlayEntry, planNavigation } from '../src/shell/overlay-history.mjs';
test('route navigation replaces overlay history entries',()=>assert.equal(planNavigation({url:'/new',currentURL:'/',overlayEntry:true}),'replace'));
test('same page closes overlay with Back, not another push',()=>assert.equal(planNavigation({url:'/',currentURL:'/',overlayEntry:true}),'back'));
test('normal routes retain normal browser history',()=>{
 assert.equal(planNavigation({url:'/new',currentURL:'/',overlayEntry:false}),'push');
 assert.equal(planNavigation({url:'/',currentURL:'/',overlayEntry:false}),'none');
});
test('overlay history ownership excludes other sessions and missing markers',()=>{
 assert.equal(isOverlayEntry({[marker]:'a'},'a'),true);assert.equal(isOverlayEntry({[marker]:'b'},'a'),false);assert.equal(isOverlayEntry(null,'a'),false);assert.equal(isOverlayEntry({},null),false);
});
