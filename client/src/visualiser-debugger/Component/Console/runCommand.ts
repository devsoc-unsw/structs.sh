import useConsolePathStore from '@/visualiser-debugger/Store/consolePathStore';

/** Runs a line entered at the console's prompt. A line that starts with no known command does nothing. */
export const runCommand = (line: string): void => {
  const shell = useConsolePathStore.getState();
  const [, command, argument] = /^(\S*)\s*(.*)$/s.exec(line.trim()) ?? [];
  switch (command) {
    case 'clear':
      if (argument === '') shell.clearConsole();
      break;
    case 'pwd':
      if (argument === '') shell.printWorkingDir();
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
      break;
  }
};
