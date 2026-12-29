import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';
import { CollapsibleSection } from './CollapsibleSection';
import { TypeAnnotation } from './TypeAnnotation';
import { StackVarAnnotation } from './StackVarAnnotation';

const Configuration = () => {
  const { typeDeclarations } = useGlobalStore().visualizer;
  const variables = useFrontendStateStore((state) => state.getCurrentStep().programState.variables);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        maxHeight: '500px',
        gap: '0.8rem',
      }}
    >
      <CollapsibleSection section="types" title="Types">
        {typeDeclarations.map((declaration, index) => (
          <TypeAnnotation typeDeclaration={declaration} key={`${declaration.typeName}-${index}`} />
        ))}
      </CollapsibleSection>

      <CollapsibleSection section="stackVariables" title="Stack Variable">
        {Object.entries(variables).map(([name, memoryValue]) => (
          <StackVarAnnotation key={name} name={name} memoryValue={memoryValue} />
        ))}
      </CollapsibleSection>
    </div>
  );
};

export default Configuration;
