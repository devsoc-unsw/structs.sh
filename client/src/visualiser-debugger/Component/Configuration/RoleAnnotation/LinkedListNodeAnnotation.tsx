import * as RadioGroup from '@radix-ui/react-radio-group';
import styles from '@/styles/Configuration.module.css';
import { AnnotationComponent, AnnotationProp } from './AnnotationComponentBase';
import { LinkedListAnnotation } from '../../../Types/annotationType';
import { useGlobalStore } from '../../../Store/globalStateStore';
import {
  defaultTypeSetting,
  findLinkedListFieldCandidates,
  getTypeSetting,
} from '../../../Store/typeSettings';
import ConfigurationSelect from '../ConfigurationSelect';

export { findLinkedListFieldCandidates };

export const LinkedListNodeAnnotation: AnnotationComponent = ({
  typeDeclaration,
}: AnnotationProp) => {
  const possibleTypeDeclForLinkedList = findLinkedListFieldCandidates(typeDeclaration);
  const typeSettings = useGlobalStore((state) => state.visualizer.typeSettings);
  const setTypeNodeData = useGlobalStore((state) => state.setTypeNodeData);
  const setTypeNodeNext = useGlobalStore((state) => state.setTypeNodeNext);
  const setting = getTypeSetting(typeSettings, typeDeclaration);
  const fallback = defaultTypeSetting(typeDeclaration);
  const nodeAnnotation: LinkedListAnnotation | null =
    setting.status === 'linkedList'
      ? setting.annotation
      : fallback.status === 'linkedList'
        ? fallback.annotation
        : null;

  const handleUpdateNodeData = (newNodeData: string, newNodeDataType: string) => {
    setTypeNodeData(typeDeclaration, newNodeData, newNodeDataType);
  };

  const handleUpdateNodeNext = (newNodeNext: string, newNodeNextType: string) => {
    setTypeNodeNext(typeDeclaration, newNodeNext, newNodeNextType);
  };

  if (!possibleTypeDeclForLinkedList || !nodeAnnotation) {
    return (
      <div className={styles.configuratorField}>
        <span>
          <span className={styles.highlightError}>Error:</span> No possible{' '}
          <span className={styles.highlightLinkedList}>linked list</span> annotation can be made.
        </span>
      </div>
    );
  }

  return (
    <div style={{ paddingTop: '10px', fontSize: '0.8rem' }}>
      <RadioGroup.Root className={styles.RadioGroupRoot} value="Stub">
        <div className={styles.configuratorField}>
          <span>Node Data</span>
          <ConfigurationSelect
            value={nodeAnnotation.value.name}
            fields={possibleTypeDeclForLinkedList.possibleValues}
            handleUpdateAnnotation={handleUpdateNodeData}
          />
        </div>

        <div className={styles.configuratorField}>
          <span>Next Node</span>
          <ConfigurationSelect
            value={nodeAnnotation.next.name}
            fields={possibleTypeDeclForLinkedList.possibleNexts}
            handleUpdateAnnotation={handleUpdateNodeNext}
          />
        </div>
      </RadioGroup.Root>
    </div>
  );
};
