"""Validate public API syntax and generate a route reference without importing the app."""
import argparse
import ast
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("mode", choices=("compatibility", "documentation"))
parser.add_argument("output", nargs="?")
args = parser.parse_args()
sources = sorted(Path("backend/neilgpt").glob("*.py"))
assert sources
if args.mode == "compatibility":
    for source in sources:
        for version in ((3, 11), (3, 12)):
            ast.parse(source.read_text(encoding="utf-8"), filename=str(source), feature_version=version)
    print(f"Syntax parsed for Python 3.11 and 3.12 across {len(sources)} files")
else:
    tree = ast.parse(Path("backend/neilgpt/app.py").read_text(encoding="utf-8"))
    routes = []
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for decorator in node.decorator_list:
                if (isinstance(decorator, ast.Call) and isinstance(decorator.func, ast.Attribute)
                    and isinstance(decorator.func.value, ast.Name) and decorator.func.value.id == "app"
                    and decorator.func.attr in ("get", "post", "put", "delete", "patch")
                    and decorator.args and isinstance(decorator.args[0], ast.Constant)):
                    routes.append((decorator.func.attr.upper(), decorator.args[0].value))
    assert len(routes) == len(set(routes)) and ("GET", "/api/health") in routes
    assert ("POST", "/api/farm") in routes
    document = "# NeilGPT API routes\n\n" + "".join(f"- `{method} {path}`\n" for method, path in sorted(routes))
    assert args.output
    Path(args.output).write_text(document, encoding="utf-8")
    print(f"Generated reference for {len(routes)} unique routes")
