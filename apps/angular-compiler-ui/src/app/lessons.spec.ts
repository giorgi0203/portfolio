import { Component, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { learningLessons } from './lessons';

@Component({ standalone: true, template: '' })
class CounterTestComponent {
  count = signal(0);
  doubled = computed(() => this.count() * 2);
  next = (value: number) => value + 1;
}

describe('Angular Learning Lab lessons', () => {
  it.each(['source', 'solution'] as const)('shows the counter empty state only before the first tick in the %s', async version => {
    const lesson = learningLessons.find(item => item.id === 'signals');
    const template = lesson?.[version].match(/template: `([\s\S]*?)`/)?.[1];
    expect(template).toBeDefined();
    await TestBed.configureTestingModule({ imports: [CounterTestComponent] })
      .overrideComponent(CounterTestComponent, { set: { template } })
      .compileComponents();
    const fixture = TestBed.createComponent(CounterTestComponent);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const label = () => Array.from(page.querySelectorAll('p')).filter(p => p.textContent?.trim() === 'Awaiting the first counter tick');
    expect(label()).toHaveLength(1);
    const button = page.querySelector<HTMLButtonElement>('#increment');
    expect(button).not.toBeNull();
    button?.click();
    fixture.detectChanges();
    expect(label()).toHaveLength(0);
    button?.click();
    fixture.detectChanges();
    expect(label()).toHaveLength(0);
  });

  it('keeps the original lessons and adds change-detection and rendering tasks', () => {
    expect(learningLessons.map(lesson => lesson.id)).toEqual([
      'signals',
      'conditional',
      'lists',
      'forms',
      'communication',
      'change-detection',
      'rendering'
    ]);

    const changeDetection = learningLessons.find(lesson => lesson.id === 'change-detection');
    const rendering = learningLessons.find(lesson => lesson.id === 'rendering');

    expect(changeDetection).toBeDefined();
    expect(changeDetection?.source).toContain('ChangeDetectionStrategy.OnPush');
    expect(changeDetection?.source).toContain("this.profile().name = 'Grace'");
    expect(changeDetection?.solution).toContain("({ ...value, name: 'Grace' })");
    expect(changeDetection?.hints.length).toBeGreaterThan(0);
    expect(changeDetection?.checks.map(check => check.kind)).toContain('click-text');

    expect(rendering).toBeDefined();
    expect(rendering?.source).toContain('ngTemplateOutletContext');
    expect(rendering?.source).toContain('let-notice="notice"');
    expect(rendering?.solution).toContain('let-notice>');
    expect(rendering?.source).toContain('@empty');
    expect(rendering?.hints.length).toBeGreaterThan(0);
    expect(rendering?.checks.map(check => check.kind)).toContain('click-text');
  });
});
