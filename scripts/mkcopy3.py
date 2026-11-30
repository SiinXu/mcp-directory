# 2026-11-30: refresh wording to the Worker-cron pipeline (every 10 minutes). Hand-translated. Runs after mkabout2.py.
import json
L=["en","zh-cn","zh-tw","ja","ko","ms","vi","fr","es","de"]
S=json.load(open("src/i18n.json"))
def k(key,*v,sub=None):
    d=dict(zip(L,v))
    if sub: S[sub][key]=d
    else: S[key]=d
k("sub","{n} servers indexed from the official MCP Registry and GitHub. {m} are ranked here on three axes: purpose, maintenance and security. Synced every 10 minutes.",
"从官方 MCP Registry 和 GitHub 收录 {n} 个服务器，其中 {m} 个按用途、维护活跃度、安全性三项打分排名。每 10 分钟同步。",
"從官方 MCP Registry 與 GitHub 收錄 {n} 個伺服器，其中 {m} 個依用途、維護活躍度、安全性三項評分排名。每 10 分鐘同步。",
"公式MCPレジストリとGitHubから{n}件を収録。そのうち{m}件を用途・メンテナンス・セキュリティの3軸で採点しています。10分ごとに同期。",
"공식 MCP 레지스트리와 GitHub에서 {n}개 서버를 수집했고, 그중 {m}개를 용도·유지보수·보안 세 가지 축으로 평가했습니다. 10분마다 동기화.",
"{n} pelayan diindeks daripada MCP Registry rasmi dan GitHub. {m} disusun di sini mengikut tiga paksi: kegunaan, penyelenggaraan dan keselamatan. Disegerakkan setiap 10 minit.",
"Đã lập chỉ mục {n} máy chủ từ MCP Registry chính thức và GitHub. {m} máy chủ được xếp hạng theo ba trục: công dụng, bảo trì và bảo mật. Đồng bộ mỗi 10 phút.",
"{n} serveurs indexés depuis le registre MCP officiel et GitHub. {m} sont classés ici selon trois axes : usage, maintenance et sécurité. Synchronisé toutes les 10 minutes.",
"{n} servidores indexados del registro oficial de MCP y GitHub. {m} se clasifican aquí en tres ejes: uso, mantenimiento y seguridad. Sincronizado cada 10 minutos.",
"{n} Server aus der offiziellen MCP-Registry und GitHub indexiert. {m} davon werden hier nach drei Achsen bewertet: Zweck, Wartung und Sicherheit. Alle 10 Minuten synchronisiert.")
k("stale","Data sync is behind: showing the last good snapshot from {t}. The sync runs every 10 minutes and will retry automatically.",
"数据同步滞后：当前显示 {t} 的上一版数据。同步任务每 10 分钟运行一次，会自动重试。",
"資料同步落後：目前顯示 {t} 的上一版資料。同步任務每 10 分鐘執行一次，會自動重試。",
"同期が遅れています。{t}時点の直近データを表示中です。同期は10分ごとに動き、自動で再試行します。",
"동기화가 지연되고 있습니다. {t} 기준 마지막 정상 데이터를 표시합니다. 동기화는 10분마다 실행되며 자동으로 재시도합니다.",
"Penyegerakan data tertangguh: memaparkan salinan terakhir yang sah dari {t}. Penyegerakan berjalan setiap 10 minit dan akan mencuba semula secara automatik.",
"Đồng bộ đang chậm: hiển thị bản dữ liệu tốt gần nhất lúc {t}. Tác vụ đồng bộ chạy mỗi 10 phút và sẽ tự thử lại.",
"Synchronisation en retard : dernier instantané valide du {t}. La synchronisation tourne toutes les 10 minutes et réessaiera automatiquement.",
"La sincronización va con retraso: se muestra la última copia válida de {t}. La sincronización se ejecuta cada 10 minutos y lo reintentará sola.",
"Synchronisation verzögert: letzter gültiger Stand vom {t}. Die Synchronisierung läuft alle 10 Minuten und versucht es automatisch erneut.")
k("foot","Data: official MCP Registry, GitHub and OSV.dev, synced every 10 minutes by an unattended job. Independent catalogue by Incidental AI, not affiliated with the projects listed.",
"数据来自官方 MCP Registry、GitHub 和 OSV.dev，由无人值守任务每 10 分钟同步。Incidental AI 独立整理，与所列项目无隶属关系。",
"資料來自官方 MCP Registry、GitHub 與 OSV.dev，由無人值守任務每 10 分鐘同步。Incidental AI 獨立整理，與所列專案無隸屬關係。",
"データ：公式MCPレジストリ、GitHub、OSV.dev。無人ジョブが10分ごとに同期。Incidental AIによる独立カタログで、掲載プロジェクトとは無関係です。",
"데이터: 공식 MCP 레지스트리, GitHub, OSV.dev. 무인 작업이 10분마다 동기화합니다. Incidental AI의 독립 카탈로그이며 등재된 프로젝트와 무관합니다.",
"Data: MCP Registry rasmi, GitHub dan OSV.dev, disegerakkan setiap 10 minit oleh tugas automatik. Katalog bebas oleh Incidental AI, tiada kaitan dengan projek yang disenaraikan.",
"Dữ liệu: MCP Registry chính thức, GitHub và OSV.dev, đồng bộ mỗi 10 phút bằng tác vụ tự động. Danh mục độc lập của Incidental AI, không liên kết với các dự án được liệt kê.",
"Données : registre MCP officiel, GitHub et OSV.dev, synchronisées toutes les 10 minutes par une tâche automatique. Catalogue indépendant d'Incidental AI, sans lien avec les projets listés.",
"Datos: registro oficial de MCP, GitHub y OSV.dev, sincronizados cada 10 minutos por una tarea automática. Catálogo independiente de Incidental AI, sin relación con los proyectos listados.",
"Daten: offizielle MCP-Registry, GitHub und OSV.dev, alle 10 Minuten automatisch synchronisiert. Unabhängiger Katalog von Incidental AI, ohne Verbindung zu den gelisteten Projekten.")
k("feat_sub","The five highest overall scores right now, recomputed whenever the data changes.",
"当前综合得分最高的五个，数据一有变化就重新计算。","目前綜合得分最高的五個，資料一有變化就重新計算。",
"現在の総合スコア上位5件。データが変わるたびに再計算。","현재 종합 점수 상위 5개, 데이터가 바뀔 때마다 다시 계산합니다.",
"Lima skor keseluruhan tertinggi sekarang, dikira semula setiap kali data berubah.","Năm điểm tổng cao nhất hiện tại, tính lại mỗi khi dữ liệu thay đổi.",
"Les cinq meilleurs scores globaux du moment, recalculés à chaque changement des données.","Las cinco mejores puntuaciones globales ahora, recalculadas cada vez que cambian los datos.",
"Die fünf besten Gesamtwerte, bei jeder Datenänderung neu berechnet.")
# About: first line of the sources paragraph + the whole limits paragraph
first={
"en":"Official MCP Registry (registry.modelcontextprotocol.io): every latest server version, new and changed servers pulled on every 10-minute run via updated_since, plus a full re-crawl once a day.",
"zh-cn":"官方 MCP Registry（registry.modelcontextprotocol.io）：抓取每个服务器的最新版本，每 10 分钟一轮用 updated_since 拉取新增和变更的服务器，并每天全量重抓一次。",
"zh-tw":"官方 MCP Registry（registry.modelcontextprotocol.io）：抓取每個伺服器的最新版本，每 10 分鐘一輪用 updated_since 拉取新增與變更的伺服器，並每天全量重抓一次。",
"ja":"公式MCPレジストリ（registry.modelcontextprotocol.io）：各サーバーの最新版を取得。10分ごとの実行で updated_since により新規・更新分を取り込み、1日1回全件を再取得します。",
"ko":"공식 MCP 레지스트리(registry.modelcontextprotocol.io): 모든 서버의 최신 버전을 수집하며, 10분마다 updated_since로 신규·변경 서버를 가져오고 하루 한 번 전체를 다시 수집합니다.",
"ms":"MCP Registry rasmi (registry.modelcontextprotocol.io): versi terkini setiap pelayan; pelayan baharu dan yang berubah ditarik pada setiap larian 10 minit melalui updated_since, dan dirangkak semula sepenuhnya sekali sehari.",
"vi":"MCP Registry chính thức (registry.modelcontextprotocol.io): phiên bản mới nhất của mọi máy chủ; máy chủ mới và thay đổi được lấy mỗi lượt 10 phút qua updated_since, và quét lại toàn bộ mỗi ngày một lần.",
"fr":"Registre MCP officiel (registry.modelcontextprotocol.io) : la dernière version de chaque serveur ; les serveurs nouveaux ou modifiés sont récupérés à chaque passage de 10 minutes via updated_since, avec un ré-indexage complet une fois par jour.",
"es":"Registro oficial de MCP (registry.modelcontextprotocol.io): la última versión de cada servidor; los servidores nuevos o cambiados se recogen en cada pasada de 10 minutos con updated_since, con un rastreo completo una vez al día.",
"de":"Offizielle MCP-Registry (registry.modelcontextprotocol.io): die neueste Version jedes Servers; neue und geänderte Server werden bei jedem 10-Minuten-Lauf über updated_since geholt, dazu einmal täglich eine vollständige Neuerfassung."}
for l in L:
    t=S["about"]["src"][l];S["about"]["src"][l]=first[l]+t[t.index("\n"):]
k("lim","A Cloudflare Worker cron runs every 10 minutes: new and changed registry servers, a slice of the daily full registry crawl, up to about 180 repository refreshes from public GitHub pages, OSV checks, then a new snapshot whenever anything changed. Discovery of new GitHub topic repos needs a GitHub token and is paused without one. If any source fails the previous snapshot stays live and a banner shows its age. Keyword matching can mislabel a category; scores describe observable hygiene, not code quality.",
"Cloudflare Worker 定时任务每 10 分钟运行一次：拉取 Registry 新增和变更的服务器、推进每日全量重抓的一部分、从 GitHub 公开页面刷新最多约 180 个仓库、查询 OSV，数据有变化时生成新快照。发现新的 GitHub 话题仓库需要 GitHub 令牌，未配置时暂停。任一来源失败时继续展示上一版快照，并用横幅标出数据时间。关键词匹配可能分错类别；分数反映可观测的维护与安全习惯，不代表代码质量。",
"Cloudflare Worker 排程每 10 分鐘執行一次：拉取 Registry 新增與變更的伺服器、推進每日全量重抓的一部分、從 GitHub 公開頁面更新最多約 180 個倉庫、查詢 OSV，資料有變化時產生新快照。發現新的 GitHub 主題倉庫需要 GitHub 權杖，未設定時暫停。任一來源失敗時繼續顯示上一版快照，並以橫幅標出資料時間。關鍵詞比對可能分錯類別；分數反映可觀測的維護與安全習慣，不代表程式碼品質。",
"Cloudflare Workerのcronが10分ごとに実行されます：レジストリの新規・更新サーバーの取得、1日1回の全件再取得の一部、GitHub公開ページからの最大約180件のリポジトリ更新、OSVの確認を行い、変化があれば新しいスナップショットを作ります。新しいGitHubトピックのリポジトリ発見にはGitHubトークンが必要で、未設定の間は止めています。いずれかのソースが失敗しても直前のスナップショットを表示し続け、バナーで時点を示します。キーワード判定でカテゴリを誤ることがあります。スコアは観測できる運用・安全面の指標で、コード品質ではありません。",
"Cloudflare Worker cron이 10분마다 실행됩니다: 레지스트리의 신규·변경 서버 수집, 하루 한 번 전체 재수집의 일부, GitHub 공개 페이지에서 최대 약 180개 저장소 갱신, OSV 확인을 거쳐 변경이 있으면 새 스냅숏을 만듭니다. 새 GitHub 토픽 저장소 발견에는 GitHub 토큰이 필요하며 없으면 일시 중지됩니다. 출처가 실패하면 이전 스냅숏을 계속 보여 주고 배너로 시점을 알립니다. 키워드 매칭은 카테고리를 잘못 붙일 수 있으며, 점수는 관측 가능한 관리·보안 습관이지 코드 품질이 아닙니다.",
"Cron Cloudflare Worker berjalan setiap 10 minit: pelayan registry baharu dan yang berubah, sebahagian rangkak penuh harian, sehingga kira-kira 180 kemas kini repositori daripada halaman awam GitHub, semakan OSV, kemudian salinan baharu apabila ada perubahan. Penemuan repositori topik GitHub baharu memerlukan token GitHub dan dijeda tanpanya. Jika sumber gagal, salinan terdahulu kekal dan sepanduk menunjukkan usianya. Padanan kata kunci boleh tersilap kategori; skor menggambarkan amalan yang dapat dilihat, bukan kualiti kod.",
"Cron Cloudflare Worker chạy mỗi 10 phút: lấy máy chủ mới và thay đổi trên registry, một phần của lượt quét toàn bộ hằng ngày, làm mới tối đa khoảng 180 kho từ trang công khai của GitHub, kiểm tra OSV, rồi tạo bản chụp mới khi có thay đổi. Việc phát hiện kho mới theo chủ đề GitHub cần token GitHub và tạm dừng khi chưa có. Nếu nguồn nào lỗi, bản trước vẫn hiển thị và có thanh thông báo thời điểm dữ liệu. Khớp từ khóa có thể xếp sai danh mục; điểm phản ánh thói quen quan sát được, không phải chất lượng mã.",
"Un cron Cloudflare Worker tourne toutes les 10 minutes : serveurs nouveaux ou modifiés du registre, une tranche du ré-indexage complet quotidien, jusqu'à environ 180 dépôts rafraîchis depuis les pages publiques de GitHub, contrôles OSV, puis un nouvel instantané dès que quelque chose a changé. La découverte de nouveaux dépôts par sujet GitHub nécessite un jeton GitHub et reste en pause sans lui. Si une source échoue, l'instantané précédent reste en ligne avec un bandeau indiquant son âge. Le repérage par mots-clés peut se tromper de catégorie ; les scores décrivent une hygiène observable, pas la qualité du code.",
"Un cron de Cloudflare Worker se ejecuta cada 10 minutos: servidores nuevos o cambiados del registro, una parte del rastreo completo diario, hasta unos 180 repositorios actualizados desde las páginas públicas de GitHub, comprobaciones de OSV y una nueva captura cuando algo cambia. Descubrir repos nuevos por tema de GitHub requiere un token de GitHub y queda en pausa sin él. Si una fuente falla, la captura anterior sigue publicada y un aviso muestra su antigüedad. La detección por palabras clave puede equivocar la categoría; las puntuaciones miden prácticas observables, no la calidad del código.",
"Ein Cloudflare-Worker-Cron läuft alle 10 Minuten: neue und geänderte Registry-Server, ein Teil der täglichen Vollerfassung, bis zu etwa 180 Repo-Aktualisierungen aus öffentlichen GitHub-Seiten, OSV-Prüfungen und danach ein neuer Stand, sobald sich etwas geändert hat. Das Entdecken neuer GitHub-Topic-Repos braucht ein GitHub-Token und ruht ohne eines. Fällt eine Quelle aus, bleibt der vorige Stand online und ein Hinweis zeigt sein Alter. Die Stichwortzuordnung kann Kategorien verfehlen; die Werte beschreiben beobachtbare Pflege, nicht Codequalität.",sub="about")
json.dump(S,open("src/i18n.json","w"),ensure_ascii=False,indent=0)
print("copy v3 ok")
