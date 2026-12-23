import { settingProblems, SETTING_GROUPS, type ExportSettings, type SettingInfo } from '../export/settings';
import type { JavaFile } from '../export';
import { button, el, text } from './dom';
import { number, select } from './form';

export interface ExportPanelEvents {
  changed(settings: ExportSettings): void;
  /** The files as they are right now. */
  files(): JavaFile[];
  save(files: readonly JavaFile[]): void;
}

/** Java for the real robot: its hardware names, and the files to download. */
export class ExportPanel {
  readonly node = el('div', 'form export');
  private readonly problems = el('ul', 'warnings');
  private readonly list = el('ul', 'files');
  private readonly preview = el('pre');
  private readonly setup = el('details');
  private groups: { box: HTMLElement; when: (s: ExportSettings) => boolean }[] = [];
  private readonly saveAll: HTMLButtonElement;
  private open = '';

  constructor(private settings: ExportSettings, private readonly events: ExportPanelEvents) {
    this.build();
    this.saveAll = button('Save all files as a zip', () => events.save(events.files()));
    this.saveAll.className = 'primary';
    this.preview.tabIndex = 0;
    this.preview.ariaLabel = 'Java code';
    this.problems.setAttribute('aria-live', 'polite');
    this.node.append(
      text('h3', 'Java for the real robot'),
      text('p', 'Unzip these into TeamCode/src/main/java/org/firstinspires/ftc/teamcode. They need version 12.0 of FIRST\'s robot SDK. Read REAL-ROBOT-TEST.md before the first run.', 'hint'),
      this.problems, this.setup, this.saveAll, this.list, this.preview,
    );
    this.refresh();
  }

  /** Shows settings that changed somewhere else. */
  setSettings(settings: ExportSettings): void {
    this.settings = settings;
    this.build();
    this.refresh();
  }

  private build(): void {
    this.groups = [];
    this.setup.replaceChildren(text('summary', 'Your robot\'s hardware'));
    for (const { title, about, settings: infos, when } of SETTING_GROUPS) {
      const box = el('div', 'form');
      box.append(text('h4', title));
      if (about) box.append(text('p', about, 'hint'));
      box.append(...infos.map((info) => this.row(info)));
      if (when) this.groups.push({ box, when });
      this.setup.append(box);
    }
  }

  /** The plan, the robot or the settings changed. */
  refresh(): void {
    for (const { box, when } of this.groups) box.hidden = !when(this.settings);
    const problems = settingProblems(this.settings);
    this.problems.replaceChildren(...problems.map((p) => text('li', p)));
    this.saveAll.disabled = problems.length > 0;
    const files = problems.length ? [] : this.events.files();
    this.list.replaceChildren(...files.map((file) => {
      const li = el('li');
      const show = button(file.name, () => { this.open = this.open === file.name ? '' : file.name; this.refresh(); });
      show.className = 'link';
      show.ariaExpanded = String(this.open === file.name);
      li.append(show, text('small', file.about), button('Save', () => this.events.save([file])));
      return li;
    }));
    // The auto's file is named after it, so follow it when the name changes.
    const shown = files.find((f) => f.name === this.open) ?? (this.open.startsWith('BioBuzzAuto_') ? files[0] : undefined);
    this.open = shown?.name ?? '';
    this.preview.hidden = !shown;
    this.preview.textContent = shown?.text ?? '';
  }

  private row(info: SettingInfo): HTMLElement {
    const change = (value: string | number | boolean) => {
      this.settings = { ...this.settings, [info.key]: value };
      this.events.changed(this.settings);
      this.refresh();
    };
    const value = this.settings[info.key];
    if (info.kind === 'number') return number(info.label, info.unit, value as number, info, change).node;
    if (info.kind === 'choice') return select(info.label, info.options, value as string, change).node;
    const input = el('input');
    if (info.kind === 'check') {
      const label = el('label', 'check');
      input.type = 'checkbox';
      input.checked = value as boolean;
      input.addEventListener('change', () => change(input.checked));
      label.append(input, text('span', info.label));
      return label;
    }
    const label = el('label', 'field');
    input.type = 'text';
    input.maxLength = 60;
    input.spellcheck = false;
    input.value = value as string;
    input.addEventListener('change', () => change(input.value.trim()));
    label.append(text('span', info.label), input);
    return label;
  }
}
