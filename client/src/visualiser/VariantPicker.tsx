import { useSyncExternalStore } from 'react';
import { Radio, RadioGroup } from '@ui-sdk/react/radio';
import { useSession } from './useVisualiser';
import type { TopicVariants } from './topics';
import styles from './VariantPicker.module.css';

const VariantPicker = ({ variants }: { variants: TopicVariants }) => {
  const session = useSession();
  const current = useSyncExternalStore(session.subscribe, () => variants.current(session.state));

  const pick = (value: string | null) => {
    const option = variants.options.find((candidate) => candidate.value === value);
    if (!option || option.value === current) return;
    session.run(option.command, []);
  };

  return (
    <RadioGroup
      className={styles.picker}
      aria-label={variants.label}
      value={current ?? null}
      onValueChange={pick}
    >
      {variants.options.map((option) => (
        <Radio key={option.value} value={option.value} className={styles.option}>
          {option.label}
        </Radio>
      ))}
    </RadioGroup>
  );
};

export default VariantPicker;
