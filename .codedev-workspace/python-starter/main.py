import datetime
import json
import math
import sys
from helpers import greet

def main():
    print("Code Dev Python Test")
    print(100 + 200)
    print(greet("Developer"))

    summary = {
        "python": sys.version.split()[0],
        "sqrt_144": math.sqrt(144),
        "timestamp": datetime.datetime.now().isoformat(timespec="seconds"),
    }
    print(json.dumps(summary, indent=2))

if __name__ == "__main__":
    main()
