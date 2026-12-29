import json
import subprocess

result = subprocess.run(
    ["target/debug/dc-web", "examples/templates/Welcome.dc", "Welcome"],
    input=json.dumps({"name": "Ada", "show": True}),
    encoding="utf-8", capture_output=True, check=True,
)
payload = json.loads(result.stdout)
print(json.dumps(payload, ensure_ascii=False))
