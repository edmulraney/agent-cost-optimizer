# Implement

## Implementing an issue

1. Read the issue thread.
2. Read every source file the ticket names with the Read tool, one call for each file, before you write code. Do not print source files with shell commands such as cat, head, sed or grep. Shell output is cut off at 30,000 characters without warning, and a cut-off file has led to wrong implementations here.
3. Make the smallest change that meets the acceptance criteria. Do not change the helper modules.
4. Add a unit test beside the source file and run `pnpm test`.
5. Stop when the tests pass. Change nothing else.
