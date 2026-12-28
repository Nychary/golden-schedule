import type { SelectHTMLAttributes } from 'react';
import { SUBJECT_LABELS, SUBJECTS } from './students';
import type { Subject } from './types';

export type SubjectSelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange'> & {
  value: Subject;
  onChange: (subject: Subject) => void;
};

export function SubjectSelect({ value, onChange, ...selectProps }: SubjectSelectProps) {
  return (
    <select {...selectProps} value={value} onChange={(event) => onChange(event.target.value as Subject)}>
      {SUBJECTS.map((subject) => (
        <option value={subject} key={subject}>{SUBJECT_LABELS[subject]}</option>
      ))}
    </select>
  );
}
