import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pythonError } from './python-error.ts'

test('a Python error shows the student\'s line and the last line of the traceback', () => {
  const tb = `Traceback (most recent call last):
  File "/lib/python314.zip/_pyodide/_base.py", line 597, in eval_code_async
    await CodeRunner(
  File "<exec>", line 3, in <module>
  File "/lib/python3.14/servo.py", line 40, in _pin
    raise ValueError(...)
ValueError: forward must be a GPIO pin number from 2 to 27, but it was 40
`
  assert.equal(pythonError(tb), 'Line 3: ValueError: forward must be a GPIO pin number from 2 to 27, but it was 40')
  assert.equal(pythonError('SyntaxError: invalid syntax'), 'SyntaxError: invalid syntax')
})
