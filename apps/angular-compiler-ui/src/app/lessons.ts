export interface LearningLesson {
  id: string;
  title: string;
  topic: string;
  minutes: number;
  description: string;
  explanation: string[];
  hints: string[];
  challenge: string;
  source: string;
  solution: string;
  checks: Array<{
    label: string;
    kind: 'text' | 'click-text' | 'fill-text';
    selector: string;
    value?: string;
    expected: string;
  }>;
}

const signalsSource = `import { Component, signal, computed } from '@angular/core';

@Component({
  selector: 'app-demo',
  standalone: true,
  template: \`
    <h2>A tiny signal counter</h2>
    <p>Count: {{ count() }}</p>
    <p>Double: {{ doubled() }}</p>
    <button id="increment" (click)="count.update(next)">Add one</button>
  \`,
  styles: ['button { padding: 10px 18px; }']
})
export class DemoComponent {
  count = signal(0);
  doubled = computed(() => this.count() * 1);
  next = (value: number) => value + 1;
}`;

const conditionalSource = `import { Component, signal } from '@angular/core';

@Component({
  selector: 'app-demo',
  standalone: true,
  template: \`
    <h2>A message with a switch</h2>
    <button id="reveal" (click)="toggle()">Toggle message</button>
    @if (false) {
      <p id="message">Secret unlocked</p>
    } @else {
      <p id="hint">The message is hidden.</p>
    }
  \`
})
export class DemoComponent {
  revealed = signal(false);
  toggle() { this.revealed.update(value => !value); }
}`;

const listSource = `import { Component, signal } from '@angular/core';

@Component({
  selector: 'app-demo',
  standalone: true,
  template: \`
    <h2>Small plans</h2>
    <p>Remaining: {{ tasks().length }}</p>
    <ul>
      @for (task of tasks(); track $index) {
        <li [id]="'task-' + task.id">
          <strong>{{ task.title }}</strong>
          <input #draft placeholder="A note for this task" (input)="onDraftInput()" />
          <p>Draft: {{ draft.value }}</p>
        </li>
      } @empty {
        <li>Everything is done. Take a break!</li>
      }
    </ul>
    <button id="reverse" (click)="reverse()">Reverse task order</button>
    <button id="finish-first" (click)="finishFirst()">Finish the first task</button>
  \`
})
export class DemoComponent {
  tasks = signal([
    { id: 1, title: 'Write a tiny app' },
    { id: 2, title: 'Try something strange' },
    { id: 3, title: 'Celebrate the small win' }
  ]);
  reverse() { this.tasks.update(tasks => [...tasks].reverse()); }
  finishFirst() { this.tasks.update(tasks => tasks.slice(1)); }
  onDraftInput() { /* The input event asks Angular to refresh the draft label. */ }
}`;

const formsSource = `import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [FormsModule],
  template: \`
    <h2>A greeting that listens</h2>
    <label for="name">Your name</label>
    <input id="name" [ngModel]="name" placeholder="Try Ada" />
    <p>Hello, {{ name || 'friend' }}!</p>
  \`,
  styles: ['input { display: block; margin-top: 8px; padding: 10px; }']
})
export class DemoComponent {
  name = '';
}`;

const communicationSource = `import { Component, Input, Output, EventEmitter, signal, forwardRef } from '@angular/core';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [forwardRef(() => StepperComponent)],
  template: \`
    <h2>A parent and a child</h2>
    <p>Total: {{ count() }}</p>
    <lab-stepper [amount]="2" (changed)="add(0)" />
  \`
})
export class DemoComponent {
  count = signal(0);
  add(amount: number) { this.count.update(value => value + amount); }
}

@Component({
  selector: 'lab-stepper',
  standalone: true,
  template: \`
    <button id="child-add" (click)="changed.emit(amount)">
      Child says: add {{ amount }}
    </button>
  \`
})
export class StepperComponent {
  @Input() amount = 1;
  @Output() changed = new EventEmitter<number>();
}`;

const changeDetectionSource = `import { ChangeDetectionStrategy, Component, Input, signal } from '@angular/core';

@Component({
  selector: 'lab-profile-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: \`
    <article>
      <h3>Profile</h3>
      <p id="profile-name">{{ profile.name }}</p>
    </article>
  \`
})
export class ProfileCardComponent {
  @Input() profile = { name: '' };
}

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [ProfileCardComponent],
  template: \`
    <h2>OnPush profile</h2>
    <lab-profile-card [profile]="profile()" />
    <button id="rename" (click)="rename()">Update profile</button>
  \`
})
export class DemoComponent {
  profile = signal({ name: 'Ada' });
  rename() {
    this.profile().name = 'Grace';
    this.profile.update(value => value);
  }
}`;

const checkOrChangeSource = `import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, Injectable, Input, Output, inject } from '@angular/core';

@Injectable()
export class CheckTrace {
  active = false;
  checked: string[] = [];
  read(name: string, value: string | number) {
    if (this.active && !this.checked.includes(name)) this.checked.push(name);
    return value;
  }
}

@Component({
  selector: 'lab-default-counter',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Default,
  template: \`
    <h3>{{ label }} counter · Default</h3>
    <p>Count: <span [id]="'count-' + label.toLowerCase()" [class.updated]="updated">{{ trace.read(label, count) }}</span></p>
    <button [id]="'increment-' + label.toLowerCase()" [disabled]="disabled" (click)="increment.emit()">Increment</button>
  \`,
  styles: ['.updated { background: #ffe08a; outline: 2px solid #a86600; }']
})
export class DefaultCounterComponent {
  @Input() label = '';
  @Input() count = 0;
  @Input() updated = false;
  @Input() disabled = false;
  @Output() increment = new EventEmitter<void>();
  trace = inject(CheckTrace);
}

@Component({
  selector: 'lab-onpush-counter',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: \`
    <h3>{{ label }} counter · OnPush</h3>
    <p>Count: <span [id]="'count-' + label.toLowerCase()" [class.updated]="updated">{{ trace.read(label, count) }}</span></p>
    <button [id]="'increment-' + label.toLowerCase()" [disabled]="disabled" (click)="increment.emit()">Increment</button>
  \`,
  styles: ['.updated { background: #ffe08a; outline: 2px solid #a86600; }']
})
export class OnPushCounterComponent extends DefaultCounterComponent {}

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [DefaultCounterComponent, OnPushCounterComponent],
  providers: [CheckTrace],
  template: \`
    <h2>Check or Change?</h2>
    <p>Click either Increment, switch the untouched sibling to OnPush, then repeat the same click.</p>
    <span hidden>{{ trace.read('App', '') }}</span>
    <div class="counters">
      @if (onPush && firstClicked !== 'Left') {
        <lab-onpush-counter label="Left" [count]="left" [updated]="updated.includes('Left')" [disabled]="disabled('Left')" (increment)="increment('Left')" />
      } @else {
        <lab-default-counter label="Left" [count]="left" [updated]="updated.includes('Left')" [disabled]="disabled('Left')" (increment)="increment('Left')" />
      }
      @if (onPush && firstClicked !== 'Right') {
        <lab-onpush-counter label="Right" [count]="right" [updated]="updated.includes('Right')" [disabled]="disabled('Right')" (increment)="increment('Right')" />
      } @else {
        <lab-default-counter label="Right" [count]="right" [updated]="updated.includes('Right')" [disabled]="disabled('Right')" (increment)="increment('Right')" />
      }
    </div>
    <button id="switch-onpush" [disabled]="!firstClicked || onPush" (click)="onPush = true">Switch untouched sibling to OnPush</button>
    <h3>Component tree · checked in the latest run</h3>
    <ul id="component-tree">
      <li [class.checked]="checked.includes('App')">App</li>
      <li [class.checked]="checked.includes('Left')">Left counter</li>
      <li [class.checked]="checked.includes('Right')">Right counter</li>
    </ul>
    <p>Green marks a checked component; gold marks a counter text node updated by Angular.</p>
    <div class="summary">
      <section id="default-run"><h3>Both Default</h3><p>Checked: {{ runs[0]?.checked || '—' }}</p><p>Updated text: {{ runs[0]?.updated || '—' }}</p></section>
      <section id="onpush-run"><h3>Untouched sibling OnPush</h3><p>Checked: {{ runs[1]?.checked || '—' }}</p><p>Updated text: {{ runs[1]?.updated || '—' }}</p></section>
    </div>
  \`,
  styles: [
    '.counters, .summary { display: flex; flex-wrap: wrap; gap: 16px; } .counters > *, .summary > * { flex: 1 1 180px; }',
    '.checked { background: #c6efce; outline: 2px solid #39784b; }'
  ]
})
export class DemoComponent {
  trace = inject(CheckTrace);
  private detector = inject(ChangeDetectorRef);
  private host = inject(ElementRef<HTMLElement>);
  left = 0;
  right = 0;
  firstClicked = '';
  onPush = false;
  checked: string[] = [];
  updated: string[] = [];
  runs: { checked: string; updated: string }[] = [];

  disabled(name: string) {
    return !!this.firstClicked && (name !== this.firstClicked || !this.onPush || this.runs.length >= 2);
  }

  increment(name: string) {
    if (!this.firstClicked) this.firstClicked = name;
    const nodes = ['Left', 'Right'].map(label => ({
      label, element: this.host.nativeElement.querySelector('#count-' + label.toLowerCase())!
    }));
    const observer = new MutationObserver(() => {});
    nodes.forEach(node => observer.observe(node.element, { childList: true, characterData: true, subtree: true }));
    if (name === 'Left') this.left++; else this.right++;
    this.trace.checked = [];
    this.trace.active = true;
    try { this.detector.detectChanges(); } finally { this.trace.active = false; }
    const mutations = observer.takeRecords();
    observer.disconnect();
    this.checked = [...this.trace.checked];
    this.updated = nodes.filter(node => mutations.some(mutation => node.element.contains(mutation.target))).map(node => node.label);
    this.runs.push({ checked: this.checked.join(', ') || 'none', updated: this.updated.map(label => label + ' counter text').join(', ') || 'none' });
    this.detector.markForCheck();
  }
}`;

const renderingSource = `import { NgTemplateOutlet } from '@angular/common';
import { Component, signal } from '@angular/core';

@Component({
  selector: 'app-demo',
  standalone: true,
  imports: [NgTemplateOutlet],
  template: \`
    <h2>Team notices</h2>
    <ng-template #noticeCard let-notice="notice">
      <article>
        <h3>{{ notice?.title }}</h3>
        <p>{{ notice?.message }}</p>
      </article>
    </ng-template>
    <p>Notices: {{ notices().length }}</p>
    <section>
      @for (notice of notices(); track notice.id) {
        <ng-container
          [ngTemplateOutlet]="noticeCard"
          [ngTemplateOutletContext]="{ $implicit: notice }"
        ></ng-container>
      } @empty {
        <p id="empty">All caught up.</p>
      }
    </section>
    <button id="dismiss" (click)="dismissFirst()">Dismiss first notice</button>
  \`
})
export class DemoComponent {
  notices = signal([
    { id: 1, title: 'Release ready', message: 'The build is green.' },
    { id: 2, title: 'Backup complete', message: 'The snapshot is saved.' }
  ]);
  dismissFirst() { this.notices.update(notices => notices.slice(1)); }
}`;

export const learningLessons: LearningLesson[] = [
  {
    id: 'signals',
    title: 'A counter with a memory',
    topic: 'Signals & computed values',
    minutes: 5,
    description: 'Change one value and let Angular keep its dependent value in sync.',
    challenge: 'The counter works, but Double is not double. Make the computed value equal twice the current count.',
    explanation: [
      'signal(0) creates writable state. Calling count() reads its current value; update changes it using the previous value.',
      'computed remembers the signals it reads and recalculates when those dependencies change. doubled should read count(), rather than keeping a separate counter.',
      'The template reads both signals. Angular tracks those reads and updates the affected text bindings after a click.',
      'In Ivy output, ɵɵtextInterpolate writes the current expression into a text node. The creation and update branches do different jobs.'
    ],
    hints: [
      'Find the computed(() => ...) expression in the class.',
      'The expression currently multiplies the count by 1. Which multiplier means double?'
    ],
    source: signalsSource,
    solution: signalsSource.replace('this.count() * 1', 'this.count() * 2'),
    checks: [
      { label: 'The counter begins at zero', kind: 'text', selector: 'body', expected: 'Count: 0' },
      { label: 'One click produces a doubled value of two', kind: 'click-text', selector: '#increment', expected: 'Double: 2' },
      { label: 'The computed value keeps following the signal', kind: 'click-text', selector: '#increment', expected: 'Double: 4' }
    ]
  },
  {
    id: 'conditional',
    title: 'Now you see it',
    topic: '@if & conditional rendering',
    minutes: 4,
    description: 'Use a signal to decide whether a piece of the page exists.',
    challenge: 'The toggle updates a signal, but the secret never appears. Connect @if to the actual state.',
    explanation: [
      '@if chooses a template branch. A false condition shows the @else branch; a true condition creates the message branch.',
      'revealed is a signal, so the condition must call revealed() to read its boolean value.',
      'Changing the signal changes which branch exists. This differs from merely hiding an element with CSS.',
      'The generated conditional instructions manage embedded views. The template condition remains the decision that drives them.'
    ],
    hints: [
      'The button already calls toggle(), and toggle already updates revealed.',
      'Replace the fixed false condition with a read of the revealed signal.'
    ],
    source: conditionalSource,
    solution: conditionalSource.replace('@if (false)', '@if (revealed())'),
    checks: [
      { label: 'The initial state shows the hidden-message hint', kind: 'text', selector: '#hint', expected: 'The message is hidden.' },
      { label: 'The first toggle reveals the message', kind: 'click-text', selector: '#reveal', expected: 'Secret unlocked' },
      { label: 'The next toggle hides it again', kind: 'click-text', selector: '#reveal', expected: 'The message is hidden.' }
    ]
  },
  {
    id: 'lists',
    title: 'Every item has an identity',
    topic: '@for & tracking',
    minutes: 6,
    description: 'Keep a task’s row and its draft together when the collection moves.',
    challenge: 'Write a note for the first task, then reverse the list: the note moves to the wrong task. Keep each row’s identity stable.',
    explanation: [
      '@for repeats the row template for each item. In this example each row also holds a draft inside its own input element.',
      'track task.id gives each row a stable identity when items are removed, inserted, or reordered.',
      'Tracking by index describes a position rather than an item. After reversing, the first position belongs to a different task but retains the old input element and draft.',
      'The signal is updated with a new array. Angular reconciles that array with the current rows; @empty supplies the no-items view.'
    ],
    hints: [
      'The list already contains every task. The problem is the identity after the track keyword.',
      'Each task already has a unique id. Use it after the track keyword.'
    ],
    source: listSource,
    solution: listSource.replace('track $index', 'track task.id'),
    checks: [
      { label: 'All tasks are rendered', kind: 'text', selector: 'ul', expected: 'Celebrate the small win' },
      { label: 'A row can hold its own draft', kind: 'fill-text', selector: '#task-1 input', value: 'Keep this note', expected: 'Draft: Keep this note' },
      { label: 'The array can be reordered', kind: 'click-text', selector: '#reverse', expected: 'Remaining: 3' },
      { label: 'The draft stays with task 1 after reordering', kind: 'text', selector: '#task-1', expected: 'Draft: Keep this note' },
      { label: 'Finishing a task updates the remaining count', kind: 'click-text', selector: '#finish-first', expected: 'Remaining: 2' },
      { label: 'The list can become empty', kind: 'click-text', selector: '#finish-first', expected: 'Remaining: 1' },
      { label: 'The empty state appears after the final task', kind: 'click-text', selector: '#finish-first', expected: 'Everything is done. Take a break!' }
    ]
  },
  {
    id: 'forms',
    title: 'A form that talks back',
    topic: 'Forms & two-way binding',
    minutes: 5,
    description: 'Send input to the component and reflect it back into the page.',
    challenge: 'Typing changes the input, but not the greeting. Make the name binding work in both directions.',
    explanation: [
      '[ngModel] sends the component value into the input. By itself, it does not assign later input changes back to name.',
      '[(ngModel)] combines an input binding with a matching change-event binding. This is the familiar two-way binding syntax.',
      'FormsModule provides the ngModel directive and the control’s value accessor.',
      'After input updates name, interpolation renders the new greeting. The browser control and Angular component now share the same value.'
    ],
    hints: [
      'Find the ngModel binding on the input element.',
      'Two-way binding uses parentheses inside square brackets: [(...)]="...".'
    ],
    source: formsSource,
    solution: formsSource.replace('[ngModel]="name"', '[(ngModel)]="name"'),
    checks: [
      { label: 'An empty name uses the friendly fallback', kind: 'text', selector: 'body', expected: 'Hello, friend!' },
      { label: 'Typing Ada updates the component greeting', kind: 'fill-text', selector: '#name', value: 'Ada', expected: 'Hello, Ada!' },
      { label: 'A second edit also updates the greeting', kind: 'fill-text', selector: '#name', value: 'Giorgi', expected: 'Hello, Giorgi!' }
    ]
  },
  {
    id: 'communication',
    title: 'Pass it down, send it up',
    topic: 'Component inputs & outputs',
    minutes: 7,
    description: 'A parent configures a child; the child reports an action back.',
    challenge: 'The child emits the right amount, but the parent always adds zero. Use the emitted event value.',
    explanation: [
      'The parent sends 2 through [amount]. The child receives it in its @Input() field, whose default would otherwise be 1.',
      '@Output() exposes an EventEmitter. changed.emit(amount) reports the child’s configured amount to the parent.',
      'The parent’s event binding receives that payload as $event. Passing a fixed zero ignores the useful data the child sent.',
      'The parent owns count; the child exposes a reusable input/output contract. forwardRef lets this single-file example refer to a child class declared further down.'
    ],
    hints: [
      'Look at (changed)="add(0)" in the parent template.',
      'Angular exposes an output event’s emitted value through the $event variable.'
    ],
    source: communicationSource,
    solution: communicationSource.replace('(changed)="add(0)"', '(changed)="add($event)"'),
    checks: [
      { label: 'The parent starts with an empty total', kind: 'text', selector: 'body', expected: 'Total: 0' },
      { label: 'The parent uses the first child event payload', kind: 'click-text', selector: '#child-add', expected: 'Total: 2' },
      { label: 'The reusable child can emit again', kind: 'click-text', selector: '#child-add', expected: 'Total: 4' }
    ]
  },
  {
    id: 'change-detection',
    title: 'Give OnPush a new identity',
    topic: 'Change detection & OnPush',
    minutes: 8,
    description: 'See why a signal and an OnPush child both need a changed input reference.',
    challenge: 'The parent mutates a profile in place, so the OnPush card keeps showing the old name. Replace the profile immutably so Angular can detect the input change.',
    explanation: [
      'The profile card uses ChangeDetectionStrategy.OnPush, so Angular checks it when an input reference changes or when the component itself is marked for checking.',
      'The parent signal uses object identity to decide whether an update is new. Returning the same mutated object does not notify signal consumers.',
      'Create a new profile object with the updated name. The signal then notifies the parent, and the changed input reference lets Angular check the OnPush child.',
      'The DOM update happens through Angular change detection; manually editing the rendered element would not update the component state.'
    ],
    hints: [
      'Look at the two lines in rename(): they mutate the current profile and return that same object.',
      'Use profile.update() to return a new object with the name set to Grace.'
    ],
    source: changeDetectionSource,
    solution: changeDetectionSource.replace(
      `    this.profile().name = 'Grace';
    this.profile.update(value => value);`,
      `    this.profile.update(value => ({ ...value, name: 'Grace' }));`
    ),
    checks: [
      { label: 'The OnPush card starts with Ada', kind: 'text', selector: '#profile-name', expected: 'Ada' },
      { label: 'An immutable signal update refreshes the OnPush input', kind: 'click-text', selector: '#rename', expected: 'Grace' }
    ]
  },
  {
    id: 'check-or-change',
    title: 'Check or Change?',
    topic: 'Change detection & DOM updates',
    minutes: 6,
    description: 'Compare checked components with the counter text Angular actually changes.',
    challenge: 'Increment either counter, switch its untouched sibling to OnPush, then repeat the same increment. Compare the two runs.',
    explanation: [
      'A check evaluates a component template; it does not mean every DOM binding changes.',
      'The experiment records template evaluations during an explicit change-detection pass and observes mutations on the two counter text nodes.',
      'A Default sibling is checked with its parent. An untouched OnPush sibling with unchanged inputs can be skipped.',
      'Only the changed counter text needs a DOM update, even when both counters were checked.'
    ],
    hints: [
      'Start with either Increment button, then use the switch before clicking the same counter again.',
      'Compare the green component tree with the gold counter text and the two summaries.'
    ],
    source: checkOrChangeSource,
    solution: checkOrChangeSource,
    checks: [
      { label: 'The first run checks both Default counters', kind: 'click-text', selector: '#increment-left', expected: 'Checked: App, Left, Right' },
      { label: 'The untouched sibling can use OnPush', kind: 'click-text', selector: '#switch-onpush', expected: 'Right counter · OnPush' },
      { label: 'The second run skips the untouched sibling', kind: 'click-text', selector: '#increment-left', expected: 'Checked: App, Left' },
      { label: 'Only the changed counter text is updated', kind: 'text', selector: '#onpush-run', expected: 'Updated text: Left counter text' }
    ]
  },
  {
    id: 'rendering',
    title: 'Render a template with context',
    topic: 'Rendering & template outlets',
    minutes: 8,
    description: 'Render a reusable template for each item and pass its context explicitly.',
    challenge: 'The notice template is instantiated for every item, but its text is blank. Read the implicit value supplied by ngTemplateOutletContext.',
    explanation: [
      'An ng-template declares a reusable embedded view; it does not render until an outlet instantiates it.',
      'ngTemplateOutletContext supplies values to the embedded view. The $implicit property is exposed by a let-variable without a context-property name.',
      'The @for block creates one outlet per notice and tracks each notice by its stable id.',
      'When the signal removes items, Angular updates the repeated views. The @empty branch renders when no notices remain.'
    ],
    hints: [
      'The outlet context has a $implicit value, not a property named notice.',
      'Change the template declaration to bind the let-notice variable to the implicit context value.'
    ],
    source: renderingSource,
    solution: renderingSource.replace('let-notice="notice"', 'let-notice'),
    checks: [
      { label: 'The first notice is rendered from the template context', kind: 'text', selector: 'body', expected: 'Release ready' },
      { label: 'Removing a notice renders the next tracked item', kind: 'click-text', selector: '#dismiss', expected: 'Backup complete' },
      { label: 'Removing the final notice renders the empty view', kind: 'click-text', selector: '#dismiss', expected: 'All caught up.' }
    ]
  }
];
