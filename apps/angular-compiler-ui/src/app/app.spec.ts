import { TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { App } from './app';
import { CompilerApiService, type CompilationOutcome } from './services/compiler-api.service';
describe('Compiler actions',()=>{
 let response:Subject<CompilationOutcome>,app:App,calls:number;
 beforeEach(()=>{response=new Subject();calls=0;TestBed.configureTestingModule({providers:[{provide:CompilerApiService,useValue:{healthCheck:()=>of(true),compile:()=>{calls++;return response;}}}]});app=TestBed.runInInjectionContext(()=>new App());});
 it('shows progress and ignores duplicate compilation clicks until completion',()=>{app.compile();app.compile();expect(app.isCompiling()).toBe(true);expect(calls).toBe(1);response.next({success:true,files:[],compiledCode:'',diagnostics:[]});expect(app.isCompiling()).toBe(false);expect(app.compilationResult()?.success).toBe(true);});
 it('stops the loader and retains diagnostics after a network failure',()=>{app.compile();response.error({success:false,diagnostics:[{message:'Unavailable',category:'error'}],errorMessage:'Unavailable'});expect(app.isCompiling()).toBe(false);expect(app.compilationResult()?.diagnostics[0].message).toBe('Unavailable');});
 it('validates trace mappings and selects the event and text source blocks',()=>{
  const source=app.componentTs(),eventStart=source.indexOf('<button id="increment"'),textStart=source.indexOf('<p>Count:');
  app['runSource']=source;
  app['receiveInspectionMap']({blocks:[{id:'event',component:'DemoComponent',tag:'button',start:eventStart,end:source.indexOf('</button>',eventStart)+9},{id:'text',component:'DemoComponent',tag:'p',start:textStart,end:source.indexOf('</p>',textStart)+4}]});
  app['receiveTrace']({eventId:'event',bindingId:'missing',name:'count',value:'1',text:'Count: 1'});
  expect(app.trace()).toBeNull();
  app['receiveTrace']({eventId:'event',bindingId:'text',name:'count',value:'1',text:'Count: 1'});
  app.selectTraceStep(0);expect(app.sourceRange()?.start).toBe(eventStart);
  app.selectTraceStep(2);expect(app.sourceRange()?.start).toBe(textStart);
  app.selectTraceStep(3);expect(app.mobileTab()).toBe('preview');
  app['receiveTrace'](null);expect(app.trace()).toBeNull();expect(app.traceAttempted()).toBe(true);
 });
});
