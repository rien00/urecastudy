#!/bin/bash
cd "$(dirname "$0")"
(sleep 1 && open "http://localhost:8787") &
echo "코드 빈칸 학습 앱을 http://localhost:8787 에서 실행합니다. (종료하려면 이 창에서 Ctrl+C)"
python3 -m http.server 8787
