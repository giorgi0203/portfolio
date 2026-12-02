import { TestBed } from '@angular/core/testing';
import { describe,it,expect,beforeEach } from 'vitest';
import { CompilerExplorerComponent } from './compiler-explorer.component';
import { fixtureSource,fixtureCode } from './compiler-fixture';
describe('Compiler explorer interactions',()=>{
  beforeEach(async()=>{await TestBed.configureTestingModule({imports:[CompilerExplorerComponent]}).compileComponents();});
  function create(code=fixtureCode){const fixture=TestBed.createComponent(CompilerExplorerComponent);fixture.componentRef.setInput('source',fixtureSource);fixture.componentRef.setInput('compiledSource',fixtureSource);fixture.componentRef.setInput('serverStatus','online');fixture.componentRef.setInput('result',{success:true,files:[{path:'demo.component.js',content:code}],compiledCode:code,diagnostics:[]});fixture.detectChanges();return fixture;}
  it('renders real output and reading comments, selects an instruction, and emits an explicitly approximate source link',()=>{
    const fixture=create(),page=fixture.nativeElement as HTMLElement;
    expect(page.querySelector('.compiler-comment')?.textContent).toContain('Create');
    const instruction=page.querySelector<HTMLButtonElement>('[data-instruction="ɵɵdomListener"]');expect(instruction).not.toBeNull();instruction?.click();fixture.detectChanges();
    expect(page.querySelector('.instruction-explanation')?.textContent).toContain('Connect a browser event');
    const focused:unknown[]=[];fixture.componentInstance.sourceFocus.subscribe(value=>focused.push(value));
    Array.from(page.querySelectorAll<HTMLButtonElement>('button')).find(button=>button.textContent?.trim()==='Show related source')?.click();
    expect(focused).toEqual([expect.objectContaining({startLine:4,approximate:true})]);
    fixture.componentInstance.view.set('raw');fixture.detectChanges();expect(page.querySelector('.compiler-comment')).toBeNull();
  });
  it('announces which generated instruction line is selected',()=>{
    const fixture=create(),page=fixture.nativeElement as HTMLElement;
    const lines=Array.from(page.querySelectorAll<HTMLButtonElement>('.generated-line:not(:disabled)'));
    const selected=lines.find(line=>line.classList.contains('selected'));
    const next=lines.find(line=>line!==selected);
    expect(selected?.getAttribute('aria-pressed')).toBe('true');
    expect(next).toBeDefined();
    next?.click();fixture.detectChanges();
    expect(next?.getAttribute('aria-pressed')).toBe('true');
    expect(selected?.getAttribute('aria-pressed')).toBe('false');
  });
  it('marks stale output and prevents old-source navigation after the editor changes',()=>{
    const fixture=create();const mapped=fixture.componentInstance.instructions().find(instruction=>instruction.sourceMatch);expect(mapped).toBeDefined();if(mapped)fixture.componentInstance.select(mapped);fixture.componentRef.setInput('source',fixtureSource+'\n// Edited');fixture.detectChanges();
    const page=fixture.nativeElement as HTMLElement;expect(page.querySelector('.stale-output')?.textContent).toContain('last compilation');
    const button=Array.from(page.querySelectorAll<HTMLButtonElement>('button')).find(button=>button.textContent?.trim()==='Show related source');expect(button?.disabled).toBe(true);
    const focused:unknown[]=[];fixture.componentInstance.sourceFocus.subscribe(value=>focused.push(value));fixture.componentInstance.showSource();expect(focused).toEqual([]);
  });
  it('displays diagnostics and source text without creating markup from compiler strings',()=>{
    const fixture=create('i0.ɵɵtext(0,"<img src=x onerror=alert(1)>");');const page=fixture.nativeElement as HTMLElement;expect(page.querySelector('img')).toBeNull();expect(page.querySelector('.generated-code')?.textContent).toContain('<img');
    fixture.componentRef.setInput('result',{success:false,errorMessage:'Bad template',diagnostics:[{message:'<script>unexpected()</script>',category:'error',file:'demo.component.ts',line:3}]});fixture.detectChanges();expect(page.querySelector('[role="alert"]')?.textContent).toContain('<script>');expect(page.querySelector('script')).toBeNull();expect(page.querySelector('.generated-code')).toBeNull();
  });
  it('pins a current result and compares a single static-to-dynamic title edit',()=>{
    const before='@Component({template:`\n<div title="Hello">Hello</div>\n`})\nclass Demo { name = signal("Hi"); }';
    const after=before.replace('title="Hello"','[title]="name()"');
    const beforeCode='if (rf & 1) { i0.ɵɵdomElement(0, "div", 0); }';
    const afterCode='if (rf & 1) { i0.ɵɵdomElement(0, "div"); }\nif (rf & 2) { i0.ɵɵdomProperty("title", ctx.name()); }';
    const fixture=create(beforeCode),page=fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('source',before);fixture.componentRef.setInput('compiledSource',before);fixture.detectChanges();
    fixture.componentInstance.pin();fixture.detectChanges();
    fixture.componentRef.setInput('source',after);fixture.detectChanges();
    expect(page.querySelector('.comparison')?.textContent).toContain('After result is stale');
    expect(page.querySelector<HTMLButtonElement>('.comparison-actions button')?.disabled).toBe(true);
    fixture.componentRef.setInput('isCompiling',true);fixture.componentRef.setInput('result',null);fixture.detectChanges();
    expect(page.querySelector('.comparison')?.textContent).toContain('Compiling the after result');
    fixture.componentRef.setInput('compiledSource',after);
    fixture.componentRef.setInput('result',{success:true,files:[{path:'demo.component.js',content:afterCode}],compiledCode:afterCode,diagnostics:[]});
    fixture.componentRef.setInput('isCompiling',false);fixture.detectChanges();
    expect(Array.from(page.querySelectorAll('.source-comparison mark')).map(mark=>mark.textContent)).toEqual(['<div title="Hello">Hello</div>','<div [title]="name()">Hello</div>']);
    expect(page.querySelector('.comparison')?.textContent).toContain('dynamic binding [title]="name()" needs an update instruction');
    expect(page.querySelector('.comparison')?.textContent).toContain('static attribute title="Hello" does not need an update instruction');
    expect(page.querySelector('.comparison')?.textContent).toContain('Approximate');
    const outputs=page.querySelectorAll('.generated-comparison pre');
    expect(outputs[0].textContent).toBe(beforeCode);expect(outputs[1].textContent).toBe(afterCode);
  });
  it('labels unsupported edits and missing output without inventing a mapping',()=>{
    const fixture=create(),page=fixture.nativeElement as HTMLElement;fixture.componentInstance.pin();fixture.detectChanges();
    fixture.componentRef.setInput('source',fixtureSource+'\n// another line');fixture.componentRef.setInput('compiledSource',fixtureSource+'\n// another line');fixture.detectChanges();
    expect(page.querySelector('.comparison')?.textContent).toContain('Template mapping is unsupported');
    fixture.componentRef.setInput('result',{success:true,files:[{path:'other.js',content:'other'}],compiledCode:'other',diagnostics:[]});fixture.detectChanges();
    expect(page.querySelector('.comparison')?.textContent).toContain('After output unavailable');
    expect(page.querySelector('.generated-comparison')).toBeNull();
  });
  it('clears pinned output when the account or workspace is reset',()=>{
    const fixture=create();fixture.componentInstance.pin();fixture.detectChanges();expect(fixture.componentInstance.pinned()).not.toBeNull();
    fixture.componentRef.setInput('accountKey','another-user');fixture.detectChanges();expect(fixture.componentInstance.pinned()).toBeNull();
    fixture.componentInstance.pin();fixture.detectChanges();fixture.componentRef.setInput('result',null);fixture.detectChanges();expect(fixture.componentInstance.pinned()).toBeNull();
  });
});
