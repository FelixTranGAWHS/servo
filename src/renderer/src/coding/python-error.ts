/**
 * A Python error as a student can read it: the line of their program it happened on, and Python's own last line
 * (like "NameError: name 'moter' is not defined"), instead of the whole traceback through Pyodide's insides.
 */
export function pythonError(traceback: string): string {
  const lines = traceback.trim().split('\n')
  const at = [...traceback.matchAll(/File "<exec>", line (\d+)/g)].at(-1)?.[1]
  return `${at ? `Line ${at}: ` : ''}${lines.at(-1)}`
}
