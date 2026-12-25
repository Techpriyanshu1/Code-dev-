import contextlib
import io
import os
import runpy
import sys
import traceback


def run_file(project_dir: str, script_path: str, args=None):
    stdout_buf = io.StringIO()
    stderr_buf = io.StringIO()
    exit_code = 0

    prev_cwd = os.getcwd()
    prev_argv = sys.argv[:]
    added_path = False

    try:
        os.chdir(project_dir)
        if project_dir not in sys.path:
            sys.path.insert(0, project_dir)
            added_path = True
        sys.argv = [script_path] + (list(args) if args else [])
        with contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(stderr_buf):
            runpy.run_path(script_path, run_name="__main__")
    except SystemExit as exc:
        exit_code = int(exc.code) if isinstance(exc.code, int) else 0
    except Exception:
        exit_code = 1
        stderr_buf.write(traceback.format_exc())
    finally:
        os.chdir(prev_cwd)
        sys.argv = prev_argv
        if added_path and project_dir in sys.path:
            sys.path.remove(project_dir)

    return [stdout_buf.getvalue(), stderr_buf.getvalue(), exit_code]
