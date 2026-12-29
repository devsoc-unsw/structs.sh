import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import {
  DataStructureAnnotation,
  DataStructureType,
  LinkedListAnnotation,
  PossibleLinkedListAnnotation,
  StructRole,
} from '../Types/annotationType';
import { Name, isNativeTypeName, isPointerType, isStructTypeName } from '../Types/programState';

export type TypeSetting =
  | { status: 'notVisualized' }
  | { status: 'linkedList'; annotation: LinkedListAnnotation }
  | { status: 'impossible' };

export type TypeSettingEvent =
  | { type: 'declare'; declaration: TypeDeclaration }
  | { type: 'setRole'; declaration: TypeDeclaration; role: StructRole }
  | { type: 'setNodeData'; declaration: TypeDeclaration; name: Name; typeName: string }
  | { type: 'setNodeNext'; declaration: TypeDeclaration; name: Name; typeName: string };

export const findLinkedListFieldCandidates = (
  typeDecl: TypeDeclaration
): PossibleLinkedListAnnotation | null => {
  if (!typeDecl.fields || !isStructTypeName(typeDecl.typeName)) {
    return null;
  }

  const possibleTypeDecl: PossibleLinkedListAnnotation = {
    typeName: typeDecl.typeName,
    possibleValues: [],
    possibleNexts: [],
  };

  typeDecl.fields.forEach((field) => {
    if (isNativeTypeName(field.typeName)) {
      possibleTypeDecl.possibleValues.push({
        name: field.name,
        typeName: field.typeName,
      });
    }
    if (
      isPointerType(field.typeName) &&
      isStructTypeName(field.typeName.slice(0, -1)) &&
      field.typeName.includes(typeDecl.typeName)
    ) {
      possibleTypeDecl.possibleNexts.push({
        name: field.name,
        typeName: field.typeName,
      });
    }
  });

  if (possibleTypeDecl.possibleValues.length >= 1 && possibleTypeDecl.possibleNexts.length >= 1) {
    return possibleTypeDecl;
  }

  return null;
};

export const defaultTypeSetting = (declaration: TypeDeclaration): TypeSetting => {
  const candidates = findLinkedListFieldCandidates(declaration);
  if (!candidates) {
    return { status: 'notVisualized' };
  }
  return {
    status: 'linkedList',
    annotation: {
      typeName: declaration.typeName as `struct ${string}`,
      type: DataStructureType.LinkedList,
      value: { ...candidates.possibleValues[0] },
      next: { ...candidates.possibleNexts[0] },
    },
  };
};

export const getTypeSetting = (
  settings: Readonly<Record<Name, TypeSetting>>,
  declaration: TypeDeclaration
): TypeSetting =>
  Object.prototype.hasOwnProperty.call(settings, declaration.typeName)
    ? settings[declaration.typeName]
    : defaultTypeSetting(declaration);

export const transitionTypeSetting = (
  current: TypeSetting | undefined,
  event: TypeSettingEvent
): TypeSetting => {
  switch (event.type) {
    case 'declare':
      return current ?? defaultTypeSetting(event.declaration);
    case 'setRole': {
      switch (event.role) {
        case StructRole.Empty:
          return { status: 'notVisualized' };
        case StructRole.LinkedList: {
          const active = current ?? defaultTypeSetting(event.declaration);
          if (active.status !== 'notVisualized') {
            return active;
          }
          const next = defaultTypeSetting(event.declaration);
          return next.status === 'linkedList' ? next : { status: 'impossible' };
        }
        default: {
          const exhaustive: never = event.role;
          return exhaustive;
        }
      }
    }
    case 'setNodeData': {
      if (current?.status !== 'linkedList' || !isNativeTypeName(event.typeName)) {
        return current ?? defaultTypeSetting(event.declaration);
      }
      return {
        status: 'linkedList',
        annotation: {
          ...current.annotation,
          value: { name: event.name, typeName: event.typeName },
        },
      };
    }
    case 'setNodeNext': {
      if (
        current?.status !== 'linkedList' ||
        !isPointerType(event.typeName) ||
        !isStructTypeName(event.typeName.slice(0, -1))
      ) {
        return current ?? defaultTypeSetting(event.declaration);
      }
      return {
        status: 'linkedList',
        annotation: {
          ...current.annotation,
          next: { name: event.name, typeName: event.typeName },
        },
      };
    }
    default: {
      const exhaustive: never = event;
      return exhaustive;
    }
  }
};

export const syncTypeAnnotation = (
  typeAnnotation: Readonly<Record<Name, DataStructureAnnotation>>,
  typeName: Name,
  setting: TypeSetting
): Record<Name, DataStructureAnnotation> => {
  switch (setting.status) {
    case 'linkedList':
      return { ...typeAnnotation, [typeName]: setting.annotation };
    case 'notVisualized':
    case 'impossible': {
      if (!Object.prototype.hasOwnProperty.call(typeAnnotation, typeName)) {
        return { ...typeAnnotation };
      }
      const next = { ...typeAnnotation };
      delete next[typeName];
      return next;
    }
    default: {
      const exhaustive: never = setting;
      return exhaustive;
    }
  }
};
