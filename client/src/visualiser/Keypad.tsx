import { ReactNode, useState } from 'react';
import { Button } from '@ui-sdk/react/button';
import { Input } from '@ui-sdk/react/input';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { useOperation } from './useOperation';
import { useSnapshot } from './useVisualiser';
import { argLabel, randomValue } from './topics';

export interface KeypadClasses {
  form?: string;
  fields?: string;
  field?: string;
  label?: string;
  input?: string;
  keys?: string;
  key?: string;
  submit?: string;
  error?: string;
}

interface KeypadProps {
  command: string;
  runLabel: ReactNode;
  classes: KeypadClasses;
  maxIndex?: number;
}

const DIGITS = ['7', '8', '9', '4', '5', '6', '1', '2', '3'];

const randomValuesText = () => [randomValue(), randomValue(), randomValue()].join(',');

const rangeHint = (max: number) => {
  if (max < 0) return 'Empty';
  return max === 0 ? '0' : `0–${max}`;
};

const Keypad = ({ command, runLabel, classes, maxIndex }: KeypadProps) => {
  const { args, values, setValue, error, invalid, onSubmit } = useOperation(command);
  const usage = useSnapshot((s) => s.documentation[command]);
  const [activeField, setActiveField] = useState(0);
  const target = Math.min(activeField, Math.max(0, args.length - 1));
  const hasArgs = args.length > 0;
  const takesList = args[target] === 'values';

  const press = (key: string) => {
    const current = values[target] ?? '';
    if (key === ',' && (!current || current.endsWith(','))) return;
    if (args[target] === 'value' && current.length >= 2) return;
    setValue(target, current + key);
  };

  const placeholderFor = (arg: string) => {
    if (arg === 'values') return '12, 40, 7';
    if (arg === 'index' && maxIndex !== undefined) return rangeHint(maxIndex);
    return arg === 'value' ? '0–99' : 'e.g. 7';
  };

  const backspace = () => setValue(target, (values[target] ?? '').slice(0, -1));

  const fillRandom = () => {
    args.forEach((arg, i) => {
      if (arg === 'values') setValue(i, randomValuesText());
      else if (arg !== 'index') setValue(i, String(randomValue()));
    });
  };

  return (
    <form className={classes.form} onSubmit={onSubmit} noValidate>
      {hasArgs && (
        <div className={classes.fields}>
          {args.map((arg, i) => (
            <Field key={arg} className={classes.field} invalid={invalid[i] || undefined}>
              <FieldLabel className={classes.label}>
                {usage?.argLabels?.[i] ?? argLabel(arg)}
              </FieldLabel>
              <Input
                className={classes.input}
                value={values[i] ?? ''}
                onValueChange={(value: string) => setValue(i, value)}
                onFocus={() => setActiveField(i)}
                data-active={(args.length > 1 && i === target) || undefined}
                inputMode={arg === 'values' ? 'text' : 'numeric'}
                autoComplete="off"
                placeholder={placeholderFor(arg)}
              />
            </Field>
          ))}
        </div>
      )}

      {hasArgs && (
        <div className={classes.keys} role="group" aria-label="Number keys">
          {DIGITS.map((digit) => (
            <Button key={digit} className={classes.key} onClick={() => press(digit)}>
              {digit}
            </Button>
          ))}
          {takesList ? (
            <Button className={classes.key} data-key="comma" onClick={() => press(',')}>
              ,
            </Button>
          ) : (
            <Button
              className={classes.key}
              data-key="random"
              onClick={fillRandom}
              disabled={args.every((arg) => arg === 'index')}
            >
              Random
            </Button>
          )}
          <Button className={classes.key} onClick={() => press('0')}>
            0
          </Button>
          <Button
            className={classes.key}
            data-key="delete"
            onClick={backspace}
            aria-label="Delete last digit"
          >
            ⌫
          </Button>
        </div>
      )}

      <Button type="submit" className={classes.submit} disabled={usage?.menu === 'disabled'}>
        {runLabel}
      </Button>
      <p className={classes.error} role="status" aria-live="polite">
        {error}
      </p>
    </form>
  );
};

export default Keypad;
