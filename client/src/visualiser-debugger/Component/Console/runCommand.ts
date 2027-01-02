import useConsolePathStore from '@/visualiser-debugger/Store/consolePathStore';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';

/** Runs a line entered at the console's prompt. A blank line does nothing, and an unknown command is reported. */
export const runCommand = (line: string): void => {
  const shell = useConsolePathStore.getState();
  const { appendConsoleChunks } = useGlobalStore.getState();
  const [, command, argument] = /^(\S*)\s*(.*)$/s.exec(line.trim()) ?? [];
  switch (command) {
    case '':
      break;
    case 'clear':
      if (argument === '') shell.clearConsole();
      else appendConsoleChunks('clear: too many arguments\n');
      break;
    case 'pwd':
      if (argument === '') shell.printWorkingDir();
      else appendConsoleChunks('pwd: too many arguments\n');
      break;
    case 'ls':
      // Options such as -la are ignored.
      shell.listFiles(argument.replace(/^(-\S*(\s+|$))+/, ''));
      break;
    case 'mkdir':
      shell.createNewDir(argument);
      break;
    case 'cd':
      shell.changeDir(argument);
      break;
    case 'touch':
      shell.createNewFile(argument);
      break;
    case 'rm':
      shell.removeFile(argument);
      break;
    default:
      appendConsoleChunks(`${command}: command not found\n`);
  }
};
