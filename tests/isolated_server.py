"""Isolated test data and loopback-only simulated phone endpoint."""
import sys,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server
server.lan_ip=lambda:'127.0.0.1'
server.PORT=18471
server.INBOX=Path(sys.argv[1])/'test-inbox'
for day in ['待分析','分析结果']:(server.INBOX/day).mkdir(parents=True,exist_ok=True)
http=server.ThreadingHTTPServer(('127.0.0.1',server.PORT),server.Handler)
http.is_phone=False
http.serve_forever()
