import assert from 'node:assert/strict';
import {EditorTextBuffer} from '../js/core/text-buffer.js';
import {CommandHistoryNavigator} from '../js/core/command-history.js';
import {GenericTokenizer,configureDefaultTokenizerRules} from '../js/core/tokenizer.js';
import {parseCommandSeedDocument,applyCommandContextCombination} from '../js/core/command-seed-loader.js';
import {OutOfBandDebugger} from '../js/core/debug-engine.js';
const b=new EditorTextBuffer();
b.refreshText('ls\nls\ncd\nls\nL S\nls\n\n');
assert.deepEqual(b.getHistoryEntries(),['ls','L S','ls','cd','ls']);
assert.deepEqual(b.getHistoryEntries({prefix:'ls'}),['ls','ls','ls']);
b.refreshText('one'); assert.deepEqual(b.getHistoryEntries(),[]);
b.refreshText('  ls -a  \nLS -a\nls'); assert.deepEqual(b.getHistoryEntries(),['LS -a','  ls -a  ']);
b.refreshText('a\nb\n'); const h=new CommandHistoryNavigator();
function navigate(direction,mode='whole'){let r=h.navigate({direction,textBuffer:b,mode}); if(r.ok){b.refreshText('a\nb\n'+r.replacement);h.acknowledgeNavigationApplied(mode,b)} return r.replacement;}
assert.equal(navigate('previous'),'b'); assert.equal(navigate('previous'),'a'); assert.equal(navigate('next'),'b'); assert.equal(navigate('next'),'');
b.refreshText('x'.repeat(2_000_000)+'\n'); assert.equal(b.getHistoryEntries()[0].length,2_000_000);
const tiny=new EditorTextBuffer({maximumCharacters:4});tiny.refreshText('abcdefgh\nz');assert.deepEqual(tiny.getHistoryEntries(),[]);
const t=new GenericTokenizer();configureDefaultTokenizerRules(t);b.refreshText('مرحبا');assert.equal(b.getTokenData(t).categories.get('Word')[0].raw,'مرحبا');t.registerRule({name:'empty',pattern:/(?=.)/gu});assert.doesNotThrow(()=>t.tokenize('😀'));t.registerRule({name:'custom',pattern:/مرحبا/u});assert.ok(b.getTokenData(t).categories.has('custom'));
const id='a'.repeat(64);const r=parseCommandSeedDocument({commandSets:[{id,commands:['ls']},{id,commands:['cd']}]});assert.notEqual(r.contexts[1].id,r.contexts[2].id);const state={commandSeedContexts:r.contexts};assert.deepEqual(applyCommandContextCombination(state,[]).commands,[]);
const d=new OutOfBandDebugger();for(let i=0;i<30;i++)d.snapshot('test',{i});assert.equal(d.snapshots.length,20);d.clear();assert.equal(d.snapshots.length,0);
console.log('core regression checks passed');
const {projectEditorText}=await import('../js/core/text-buffer.js');
const text=nodeValue=>({nodeType:3,nodeValue});
const el=(tagName,...childNodes)=>({nodeType:1,tagName,childNodes,hasAttribute:()=>false,getAttribute:()=>null});
for(const [doc,expected] of [
 [el('ARTICLE',text('one'),el('DIV',text('two')),el('DIV',el('BR'))),'one\ntwo\n'],
 [el('ARTICLE',el('DIV',text('one')),el('DIV',el('BR')),el('DIV',el('BR'))),'one\n\n'],
 [el('ARTICLE',text('one'),el('BR'),el('BR')),'one\n'],
 [el('ARTICLE',text('one\n\n')),'one\n\n'],
 [el('ARTICLE',el('DIV',text('one')),el('DIV',el('B',text('two')),text(' three'))),'one\ntwo three']
]) assert.equal(projectEditorText(doc).text,expected);
b.refreshText('alpha\nalpine\nbeta\nal');h.reset();
const step=(direction,mode)=>{const r=h.navigate({direction,textBuffer:b,mode});if(r.ok){b.refreshText('alpha\nalpine\nbeta\n'+r.replacement);h.acknowledgeNavigationApplied(mode,b)}return r.replacement};
assert.equal(step('previous','matching'),'alpine');assert.equal(step('previous','matching'),'alpha');assert.equal(step('next','matching'),'alpine');assert.equal(step('next','matching'),'al');assert.equal(step('previous','whole'),'beta');assert.equal(step('previous','matching'),'alpine');assert.equal(step('next','matching'),'al');
console.log('DOM projection and mode-switch checks passed');
