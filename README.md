# 3DP Workshop

Layerling（3D CAD）のデザイン（`.lyl`）と SolidCraft（パラメトリック 3D CAD）の設計を、ワークショップ単位でサーバに保存・共有・リミックスするための Web サービスです。
xcratch-workshop の Layerling 版で、Next.js 15 (App Router) + Prisma (SQLite) で構成されています。

- 開催者: Google OAuth でログインし、ワークショップ・セッション・参加コードを管理
- 参加者: 参加コード + 表示名で参加。表示名はワークショップ内で一意で、同じ名前を入れると同じ人として入り直せる。PIN（4 桁）は参加後にマイページで本人が設定・解除できる。参加コードなしにして、参加 URL だけで参加させることもできる
- 作品: エディタ（iframe 埋め込み）から保存 API 経由でサーバに保存。ギャラリーで共有・ダウンロード・リミックス。「新しく作る」で作品ごとにエディタ（Layerling / SolidCraft）を選ぶ
- ライセンス: MIT（`LICENSE` 参照）。Layerling のコード・CSS・ロゴは含みません。エディタとは HTTP API / postMessage / iframe のみで連携する別プログラムです。
  SolidCraft（[tangency-labs/solidcraft](https://github.com/tangency-labs/solidcraft)、MIT OR Apache-2.0）は公式リリースの web 版を改変せずに配信するだけで、コードはこのリポジトリに含みません。名前は文字の「SolidCraft」だけを使い、ロゴ・アイコンは使いません。

## 構成

| パス | 内容 |
|---|---|
| `src/app/` | 画面 (`/`, `/login`, `/dashboard`, `/account`, `/[slug]`, `/[slug]/join`, `/[slug]/mypage`, `/[slug]/admin`, `/[slug]/projects/...`) と API (`/api/...`) |
| `src/lib/access.ts` | 閲覧・編集権限の判定（単一情報源。見えない作品は 404） |
| `src/lib/lyl.ts` | `.lyl` 検証（fflate。project.json のみ展開、zip bomb ガード） |
| `src/lib/editors.ts` / `src/lib/solidcraft.ts` | エディタの種類（`Project.editor`: `layerling` / `solidcraft`）と SolidCraft の設計 JSON の検証 |
| `src/components/EditorShell.tsx` | エディタ画面の共通部分（戻る・保存の依頼・ブラウザの戻る）。`EditorFrame`（Layerling）と `SolidCraftFrame` が使う |
| `src/lib/strings.ts` | 日本語 UI 文言 |
| `src/app/globals.css` / `src/lib/ui.ts` | Tailwind CSS v4 のデザイントークンと共通ユーティリティ（独自デザイン） |
| `prisma/` | スキーマ・マイグレーション・シード |
| `deploy/`, `scripts/build-bundle.sh`, `.github/workflows/` | Nginx 設定例、PM2 設定、サーバ側デプロイスクリプト、バンドル作成、自動デプロイ、バックアップ cron 例 |

`basePath` は `/3dp` 固定です（`next.config.ts`）。

## セットアップ（開発）

```bash
npm install
cp .env.example .env          # 値を編集（SESSION_SECRET は必ず変更）
npx prisma migrate dev        # SQLite を作成
npm run db:seed               # デモ開催者 + デモワークショップ
npm run dev                   # http://localhost:3010/3dp
```

シードで作られるもの:

- 開催者 `demo@example.com`（開発用パスワードログインで使用。パスワードは `prisma/seed.ts` を参照）
- ワークショップ `/demo`（参加コード `DEMO01`、セッション 2 つ）

追加の管理者は `npx tsx scripts/create-admin.ts <email> <name> [password]` で作成できます。

### 環境変数

| 変数 | 既定 | 説明 |
|---|---|---|
| `APP_ORIGIN` | `http://localhost:3010` | 公開 origin（OAuth リダイレクト用） |
| `DATABASE_URL` | - | 例 `file:./dev.db`、本番 `file:/var/lib/3dp-workshop/app.db` |
| `STORAGE_DIR` | `./data/storage` | 作品ファイル (`projects/<uid>/<ts>.lyl`, `thumbnails/<ts>.png`) と資料ファイル (`materials/<uid>`) |
| `SESSION_SECRET` | - | JWT 署名鍵（32 文字以上。本番必須） |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | - | 開催者 Google ログイン |
| `ALLOWED_EMAIL_DOMAINS` | 空 | 許可ドメイン（カンマ区切り。空なら制限なし） |
| `PASSWORD_LOGIN_ENABLED` | 非 production で `true` | 開発用パスワードログイン。本番は `false` 推奨 |
| `MAX_PROJECT_BYTES` / `MAX_THUMBNAIL_BYTES` | 50MB / 5MB | 上限（超過は 413） |
| `MAX_MATERIAL_BYTES` | 20MB | 資料ファイル 1 件の上限（超過は 413） |
| `KEEP_VERSIONS` | 20 | 作品ごとに保持する版数 |
| `EDITOR_BASE_URL` | `/3dp/editor/` | iframe が読むエディタの URL |
| `EDITOR_DEV_URL` | 空 | 開発時のみ。エディタ dev サーバの URL（下記） |
| `SOLIDCRAFT_BASE_URL` | `/3dp/solidcraft/` | iframe が読む SolidCraft の URL（同一オリジン必須） |
| `SOLIDCRAFT_DEV_URL` | 空 | 開発時のみ。SolidCraft を配信する dev サーバの URL（下記） |

### エディタを同一オリジンで開発する

エディタ（tukumana-layerling の workshop-mode ブランチ）を別ポートで起動し、`EDITOR_DEV_URL` に指定すると、
dev サーバが `/3dp/editor/*` をそこへリライトして同一オリジンに見せます（cookie がそのまま使えます）。

```bash
# エディタ側（例）
cd ../tukumana-layerling/apps/web && npm run dev -- -p 3000
# このリポジトリ側
EDITOR_DEV_URL=http://localhost:3000 npm run dev
```

エディタの static export（`LAYERLING_BASE_PATH=/3dp/editor npm run export` → `apps/web/.next-export/`、
終了後 `npm run guide` で非 basePath 版ガイドを戻す）を配信する場合は、同梱の静的サーバを使います
（wasm の MIME 付き。export 内のアセットは `/3dp/editor/...` 付きでも無しでも解決します）。

```bash
node scripts/serve-editor-dev.mjs [exportDir] [port]   # 既定: ../tukumana-layerling-workshop-mode/apps/web/.next-export, 3020
EDITOR_DEV_URL=http://localhost:3020 npm run dev
```

エディタは `/3dp/editor/`（末尾スラッシュあり）で開く前提です（相対パスでアセットを参照するため）。
`next.config.ts` の `skipTrailingSlashRedirect: true` で、dev のリライト経由でも 308 でスラッシュが外れないようにしています。
`EDITOR_DEV_URL` 未設定の開発環境では、エディタページにヒントが表示されます。
連携確認時のスクリーンショットは `docs/screenshots/` にあります。

### SolidCraft を開発環境で使う

公式リリースの web 版を取得し（`gh` が必要。SHA-256 を検証して `.solidcraft-web/` に展開。git には入れない）、
プレフィックス付きで配信します。dev サーバが `/3dp/solidcraft/*` をそこへリライトします。

```bash
scripts/fetch-solidcraft.sh 0.53.0      # 省略時は latest
SERVE_PREFIX=/3dp/solidcraft node scripts/serve-editor-dev.mjs .solidcraft-web 3021
SOLIDCRAFT_DEV_URL=http://localhost:3021 npm run dev
```

Claude Desktop では `.claude/launch.json` の `solidcraft` → `workshop` の順に起動します。
SolidCraft は開いた場所をスコープに Service Worker を登録するため、配信サーバは `SERVE_PREFIX` の下だけを返します。

## エディタ連携（iframe + 保存 API）

作品ごとのエディタは `Project.editor`（`layerling` / `solidcraft`。既定は `layerling`）。リミックスは元の作品と同じエディタになる。
以下の Layerling との契約は変わらない。SolidCraft との連携は後述。

iframe の URL:
`{EDITOR_BASE_URL}?workshop=1&api=<origin>/3dp&slug=&project_id=&title=&session_id=&mode=remix&readonly=1`（該当するものだけ）

- `title` は既存作品を開くときのサイト上のタイトル。エディタは `.lyl` 内の名前の代わりにこれを作品名にする

保存 API（実 URL は `/3dp/api/store/...`、cookie 認証）:

- `GET  /api/store/projects/[id]` → `.lyl`（`application/vnd.layerling.project+zip`）
- `POST /api/store/workshops/[slug]/projects?sessionId=&originalId=&title=` multipart `project`(.lyl) / `thumbnail`(png, 任意) → `{ id, versionTimestamp }`
  - `originalId` が閲覧可能なら親のセッションに置き、リミックス元として記録
- `PUT  /api/store/projects/[id]` 同上。内容（sha256）が最新版と同一なら版を作らず既存の timestamp を返す
- エラー: 400 不正な `.lyl`/PNG、401 未ログイン、403 閲覧可だが編集不可、404 見えない、413 サイズ超過（JSON `{error}`）
- エディタが保存する `.lyl` には、エディタの設定にある件数（既定 100）の元に戻す履歴が入る。閉じて開き直しても元に戻す操作と履歴表示が使える。413 のときは履歴なしで保存し直す

postMessage（同一オリジン検証付き）:

- editor → 親 `{type:'3dp-workshop:project-id-updated', projectId}`
- editor → 親 `{type:'3dp-workshop:project-renamed', title}`（エディタで作品名を変えたとき。親はヘッダーの表示を更新）
- 親 → editor `{type:'3dp-workshop:save-request', requestId}` / editor → 親 `save-ack`（5 秒）、`save-result {ok, saved}`（30 秒）
- 親はタブ非表示時と「戻る」ボタン、ブラウザの戻る、60 秒ごとの自動保存で保存を依頼（エディタは前回の保存から変更があるときだけ保存する。開いた直後の状態は保存済みとみなすので、新規で何も触らなければ作品は作られない）。ブラウザの戻るは、エディタを開いたときに積む同じ URL の履歴エントリで受け止め、保存してからもう一度戻る（保存に失敗したらエントリを積み直してエディタにとどまる）
- タイトルの同期: エディタで名前を変えると保存対象になり、PUT で届いた名前が最新版の名前と違えばタイトルを追従させる。サイトで変えたタイトルは iframe URL の `title` でエディタに渡る

### SolidCraft（親ページが保存する）

SolidCraft はエディタ側を改造せずに連携する。`{SOLIDCRAFT_BASE_URL}?embed=editor`（アプリバー・スタートページ・ブラウザ内保存のない編集用の埋め込み）を
同一オリジンの iframe で開き、親（`src/components/SolidCraftFrame.tsx`）が `iframe.contentWindow.solidcraft`
（SolidCraft の [browser command API](https://github.com/tangency-labs/solidcraft/blob/main/docs/browser-api.md)）で設計を出し入れして、保存 API に送る。postMessage は使わない。

- 開く: `GET /api/store/projects/[id]`（`application/json`）→ `document.import {text, name: サイトのタイトル}`。新規は空の設計に名前を付ける
- 保存: `document.export` → `{name, revision, dirty, text}`。`dirty` のときだけ、新規・リミックスは `POST ...?editor=solidcraft&sessionId=`（または `originalId=`）、既存は `PUT`。multipart の `project` は `text`（設計 JSON）、`thumbnail` はキャンバスから切り出した PNG。成功したら `document.saved {revision}`
- 保存の契機: Layerling と同じ（「戻る」、ブラウザの戻る、タブ非表示、60 秒ごとの自動保存。間隔は `EditorShell` の `AUTOSAVE_MS`）
- 検証（`src/lib/solidcraft.ts`）: UTF-8 の JSON オブジェクトで `format` が `solidcraft/<数字>`、16 MiB 以下（`document.import` の上限）。作品名は `name`。形状の中身は見ない
- 閲覧専用: SolidCraft の画面では編集できてしまうので、保存しないだけ（ヘッダーに「閲覧専用」と表示）
- ダウンロード: `/api/projects/[id]/download.json`（Layerling の作品は `download.lyl`。合わないほうは 404）
- 保存ファイル: `storage/projects/<uid>/<ts>.json`（Layerling は `.lyl`）
- STL / 3MF の書き出し（`src/components/MeshExportButtons.tsx`）: 埋め込み編集モードの SolidCraft は、書き出したファイルを利用者に渡さない（メニューの「メッシュとして保存」は何も起きない）。そこで、作品ページとエディタのヘッダーのボタンから、通常モードの SolidCraft（`{SOLIDCRAFT_BASE_URL}`）を透明な iframe で開き、`document.import` → `file.export_stl` / `file.export_3mf`（`path: /downloads/<作品名>.<拡張子>`）を実行する。`/downloads/` に書いたファイルは SolidCraft 自身がダウンロードにする。作品ページは保存済みの版（`download.json`）、エディタは開いている設計（未保存の変更を含む）を書き出す
- 元に戻す / やり直す: 埋め込み編集モードの SolidCraft には、このボタンが無い（キーボードの Ctrl+Z / Ctrl+Shift+Z だけ）。エディタのヘッダーにボタンを置き、`window.solidcraft.execute("edit.undo")` / `("edit.redo")` を呼ぶ。スマホ幅では作品名が入らなくなるため、ヘッダーの STL / 3MF ボタンは隠す（作品ページから書き出せる）

## テスト

```bash
npm test          # vitest（一時 SQLite + 一時ストレージ）
npm run typecheck
npm run lint
npm run build
```

## デプロイ（tukumana.si.aoyama.ac.jp）

**main への push で自動的に本番へデプロイされます。** エディタは Actions から手動で配信します。

```
main へ push
  → GitHub Actions（.github/workflows/deploy.yml）
      build:  npm ci → typecheck / lint / test → scripts/build-bundle.sh → artifact「3dp-workshop-app-<sha>」
      deploy: POST https://tukumana.si.aoyama.ac.jp/3dp/api/deploy（Bearer DEPLOY_SECRET）
              → /3dp/api/health の commit が <sha> になるまで待つ
  → アプリ（/api/deploy）が deploy/server-deploy.sh をバックグラウンドで起動
      artifact を取得・検証 → 現在の版を退避 → /opt/3dp-workshop を入れ替え → prisma migrate deploy
      → pm2 restart → health check（失敗したらファイルを前の版に戻す）

Actions「Deploy Editor」→ Run workflow（ref 既定 workshop-mode）
  → tukumanalab/layerling を checkout → LAYERLING_BASE_PATH=/3dp/editor npm run export（コミュニティリンク・更新通知は off）→ artifact「3dp-workshop-editor-<sha>」
  → 同じ Webhook（component: editor）→ /var/www/3dp-workshop-editor を入れ替え

Actions「Deploy SolidCraft」→ Run workflow（version 既定 latest。例: 0.53.0）
  → tangency-labs/solidcraft のリリースから solidcraft-web-<版>.zip を取得 → SHA256SUMS.txt で検証 → gzip_static 用の .gz を添える
  → artifact「3dp-workshop-solidcraft-<タグのコミット sha>」→ 同じ Webhook（component: solidcraft）→ /var/www/3dp-workshop-solidcraft を入れ替え
```

- サーバは 2GB RAM のため、**サーバではビルドしない**。ビルドは GitHub Actions 上で行う。
- アプリは専用ユーザー `webapps` の PM2 で動かす（m-pass と同じ）。サーバ上の操作は `sudo -u webapps -H ...` で行う。
- ロールバックで戻るのはファイルだけ。**DB のマイグレーションは戻らない**ため、マイグレーションは前の版のコードでも動く形（列の追加など）にする。
- サーバ上の構成: `/opt/3dp-workshop`（アプリ。`.env`・`logs/`・`.deploy-state/` は入れ替え対象外）、`/var/lib/3dp-workshop`（DB と `storage/`）、`/var/www/3dp-workshop-editor`（エディタ）、`/var/www/3dp-workshop-solidcraft`（SolidCraft）。PM2 は `deploy/ecosystem.config.cjs`（PORT 8010）。

### 通常のデプロイ

1. main に push（または PR をマージ）する。
2. GitHub の **Actions** で「Build and Deploy」が成功したことを確認する（新しい版が応答するまで待つので、緑ならデプロイ済み）。
3. 必要ならサーバでログを見る: `tail -f /opt/3dp-workshop/logs/deploy.log`、`sudo -u webapps -H pm2 logs 3dp-workshop --lines 50`

エディタを更新したら、Actions の「Deploy Editor」を **Run workflow** で実行する。SolidCraft の版を上げるときは「Deploy SolidCraft」を Run workflow で実行する（wasm が約 190 MB あるため、利用者は初回に gzip 後で約 65 MB をダウンロードする。2 回目以降は SolidCraft の Service Worker のキャッシュから読む）。ビルドだけ行いたいときは「Build and Deploy」を Run workflow で実行し、`deploy` のチェックを外す。

### 手動デプロイ・ロールバック

指定したコミットの artifact（保存期間 30 日）を配置する。ロールバックするときは戻したいコミットを指定する（エディタは layerling 側のコミット、SolidCraft はリリースのタグが指すコミット）。

```bash
sudo -u webapps -H /opt/3dp-workshop/deploy/server-deploy.sh app <commit-sha(40桁)>
sudo -u webapps -H /opt/3dp-workshop/deploy/server-deploy.sh editor <commit-sha(40桁)>
sudo -u webapps -H /opt/3dp-workshop/deploy/server-deploy.sh solidcraft <commit-sha(40桁)>
```

### 初回セットアップ

1. サーバ準備: `/opt/3dp-workshop`、`/var/lib/3dp-workshop`、`/var/www/3dp-workshop-editor`、`/var/www/3dp-workshop-solidcraft`（`webapps` 所有）を作り、`/opt/3dp-workshop/.env` に本番の環境変数を置く
   （`DATABASE_URL=file:/var/lib/3dp-workshop/app.db`、`STORAGE_DIR=/var/lib/3dp-workshop/storage`、`APP_ORIGIN=https://tukumana.si.aoyama.ac.jp`、`PASSWORD_LOGIN_ENABLED=false` など）。
2. Nginx: `deploy/nginx-3dp-workshop.conf` を既存の server ブロックに追加（`client_max_body_size 60m`、エディタと SolidCraft は alias 配信。SolidCraft は `gzip_static on` と `application/wasm`）。
   旧 URL `/3dp-workshop/...` は `/3dp/...` へ 301 リダイレクトする（配布済みの QR コード・共有リンク用）。
   サーバ上のディレクトリ名と PM2 名は URL と無関係なので `3dp-workshop` のまま。
3. Google OAuth: リダイレクト URI に `https://tukumana.si.aoyama.ac.jp/3dp/api/auth/google/callback` を登録。
4. GitHub: リポジトリの **Settings → Secrets and variables → Actions** に Secret `DEPLOY_SECRET`（`openssl rand -hex 32` などで生成）を登録。
5. artifact 取得用トークン: fine-grained personal access token を作る（Repository access: `tukumanalab/3dp-workshop` のみ、Permissions: **Actions: Read-only**）。
   有効期限が切れると `deploy.log` に artifact の取得エラーが出るので、期限前に更新する。
6. `webapps` への移行（管理者が一度だけ。`webapps` ユーザー、システム全体の Node 22 / PM2、`pm2-webapps` の自動起動は m-pass の移行で用意済み）。数十秒止まる。

   ```bash
   # 6-1. 今まで動かしていたユーザー（例: ky）の PM2 から外す（ky で実行。他のアプリがあるので pm2-ky 自体は止めない）
   pm2 delete 3dp-workshop
   pm2 save

   # 6-2. 所有者を変更し、.env に自動デプロイ用の値を追加
   sudo chown -R webapps:webapps /opt/3dp-workshop /var/lib/3dp-workshop /var/www/3dp-workshop-editor
   sudo -u webapps -H nano /opt/3dp-workshop/.env   # DEPLOY_SECRET（4 と同じ値）と GITHUB_ARTIFACT_TOKEN（5）を追加
   sudo chmod 600 /opt/3dp-workshop/.env

   # 6-3. 初回だけ手動でデプロイ（サーバにはまだ server-deploy.sh も /api/deploy も無いため）。
   #      この仕組みを含むコミットを main に push し、Actions の build が成功してから実行する
   #      （このときの deploy ジョブは /api/deploy がまだ無いので失敗するが問題ない）
   SHA=<push したコミットの sha(40桁)>
   curl -fsSL -o /tmp/server-deploy.sh "https://raw.githubusercontent.com/tukumanalab/3dp-workshop/$SHA/deploy/server-deploy.sh"
   sudo -u webapps -H bash /tmp/server-deploy.sh app "$SHA"

   # 6-4. エディタも webapps で配置し直す（Actions の「Deploy Editor」を Run workflow）
   ```

7. sudo の設定（担当者がパスワードなしで操作できるようにする場合）: `sudo visudo -f /etc/sudoers.d/webapps` の既存の行に
   `/opt/3dp-workshop/deploy/server-deploy.sh` を追加する。
8. バックアップ: `deploy/backup-cron.example`（SQLite と storage を日次で退避）。

### トラブルシューティング

- Actions の deploy ジョブが `401`: GitHub の Secret `DEPLOY_SECRET` とサーバの `.env` の値が違う。`503`: サーバの `.env` に `DEPLOY_SECRET` が無い（追加後 `sudo -u webapps -H pm2 restart 3dp-workshop`。`.env` は起動のたびに読み直される）。
- 「新しい版になりませんでした」: `/opt/3dp-workshop/logs/deploy.log` を見る。
  - 「…が見つかりません」: `GITHUB_ARTIFACT_TOKEN` の期限切れ・権限不足、または artifact の保存期間切れ。
  - 「ヘルスチェックに失敗しました」: 前の版に戻っている。`sudo -u webapps -H pm2 logs 3dp-workshop` と `/opt/3dp-workshop/.deploy-state/failed` を確認する。
- やってはいけないこと: サーバ上で `npm run build` をしない。`sudo npm` / `sudo` で直接ファイルを書かない（所有者が root になり `webapps` から操作できなくなる）。`.claude/worktrees/` の worktree から `scripts/build-bundle.sh` を実行しない（server.js が奥に入る。スクリプトがエラーで止める）。

### ワークショップ管理

ワークショップの運営メンバー（主催者・共同運営者）は `/3dp/<slug>/admin` で管理します。タブ構成は次のとおりです（`?tab=`）。

| タブ | できること |
|---|---|
| 基本設定 `settings` | 参加コードの表示・再発行・任意のコードへの変更（英数字とハイフンで 4〜20 文字）・参加コードなし（参加 URL を知っていれば誰でも参加できる）への切り替え、参加案内（QR）の印刷、タイトル・説明・公開範囲・受付の開閉、ワークショップ全体の資料の編集、ワークショップの削除（主催者のみ） |
| 運営メンバー `staff` | 一覧。運営メンバーは共同運営者の検索・追加。主催者はさらに共同運営者の削除と、共同運営者への主催者の委譲（元の主催者は共同運営者として残る） |
| 参加者 `participants` | 事前登録（1 人ずつ／「表示名,PIN」形式でまとめて。同名はスキップ）、PIN の指定・再発行・解除、改名（同名不可）、削除（論理削除。最終アクセス日で絞り込んで選択した人をまとめて削除もできる）、参加カード（表示名と QR）の印刷 |
| セッション `sessions` | 追加・編集（名前・公開範囲・作品の既定共有、そのセッションの資料）・並べ替え・削除 |
| 作品 `projects` | 未共有を含む全作品の一覧、共有の切替、教材指定、削除 |

- 開催期間（開始・終了日時）の概念はありません。作品の作成・保存と新規参加は「参加を受け付ける」（`isOpen`）だけで止めます。アーカイブ機能もありません。
- 共同運営者として追加できるのは、一度ログインしたことがある有効なユーザーだけです（メールアドレスか候補検索で指定）。
- 権限: 共同運営者の追加は運営メンバー全員（`canAddStaff`）。共同運営者の削除、主催者の委譲、ワークショップ削除は主催者のみ（`canManageStaff`）。それ以外の管理操作は運営メンバー全員（`isWorkshopStaff`）。サイト管理者は運営メンバーではありません。
- 資料: ファイル（`MAX_MATERIAL_BYTES` まで）とリンク。ワークショップ全体の資料は基本設定タブ、セッションの資料はセッションの「編集」で追加・削除し、見られる人（誰でも／参加者／運営のみ）を変更します。
- 教材: 運営メンバーが作品を「教材」に指定すると、ギャラリーの先頭に「教材」として分けて表示されます（共有の有無とは独立。参加者は指定できません）。
- 資料の可視性（`canViewMaterial`）: 運営メンバーは常に可。それ以外はワークショップ（セッション付きならそのセッション）を見られることが前提で、`EVERYONE` は誰でも、`PARTICIPANT` は参加者とサイト管理者、`STAFF` は運営メンバーのみ。ファイルは常に `Content-Disposition: attachment` で配信します。
- 参加・再ログイン（`POST /join {displayName, joinCode?, pin?}`）: 表示名は NFKC・大文字小文字・空白の違いを無視して照合し、削除されていない参加者の中で一意です（DB の `loginId` は内部用で画面には出しません）。
  - 新しい名前 → 参加コード（設定があれば）と受付中が必要。参加者を作る。
  - 既存の名前で PIN あり → PIN が合えば入れる（参加コード不要）。無い・違うときは 401 `{needPin: true}`。
  - 既存の名前で PIN なし → 参加コードが必要（受付終了後も入れる）。
  - 古いデータで同名が複数いる名前は 409（管理画面で改名して解消）。
- 本人の PIN: `PATCH /me {pin, currentPin?}` で設定・変更、`{clearPin: true, currentPin}` で解除。PIN 設定済みなら `currentPin` が必要。
- 参加カードの QR は `/<slug>/join?code=<参加コード>&name=<表示名>`。以前の ID カードの `?id=<loginId>` も、その人の表示名を入れた参加画面を開きます。

主な API（すべて `/3dp/api/workshops/<slug>` 配下）:
- `GET/POST /staff`、`DELETE /staff/<userId>`、`GET /staff/candidates?q=`、`POST /owner {userId}`
- `POST /participants {participants:[{displayName, pin?}]}` → `{created, skipped:[{line, reason}]}`、`PATCH /participants/<id> {pin | resetPin | clearPin | displayName}`、`DELETE /participants {ids:[...]}` → `{deleted}`（まとめて論理削除）
- `PATCH /sessions/reorder {ids}`
- `GET/POST /materials`（POST は multipart `file,title,sessionId?,audience?` か JSON `{title,url,sessionId?,audience?}`）、`PATCH/DELETE /materials/<id>`、`GET /materials/<id>/file`
- 作品の教材指定は `PATCH /api/projects/<id> {isTeachingMaterial}`（運営メンバーのみ）

### アカウント設定

サイト管理者・開催者は `/3dp/account`（ヘッダーの人型アイコン）で自分の表示名とパスワードを変更できます。

- 表示名: `PATCH /api/account` `{name}`（1〜100 文字。権限やメールは変更不可）
- パスワード: `POST /api/account/password` `{currentPassword, newPassword}`（8〜200 文字）。パスワード設定済みなら現在のパスワードが必要。Google ログインのみでパスワード未設定のユーザーは、現在のパスワードなしで新規設定できる。`PASSWORD_LOGIN_ENABLED` が無効なら 404 で、画面にも入力欄は出ない。ユーザーごとに 1 分 10 回までのレート制限あり

### サイト管理（admin）

最初の管理者はサーバ上で `npm run create-admin`（`scripts/create-admin.ts <email> <name> [password]`）で作成します。以降は、サイト管理画面 `/3dp/admin`（ヘッダーの「サイト管理」リンク。admin 以外には 404）から次の操作ができます。

- 統計 / ユーザー管理（検索、事前登録、権限・状態の変更、名前とメールの編集、削除）/ ワークショップの横断管理（公開範囲・受付の切替、開催者の付け替え、削除）/ サイト設定（サイト名、説明、フッター文言、運営者名・連絡先）
- admin になる方法: `create-admin`、管理画面での事前登録（同じメールで Google ログインすると紐付く）、既存 admin による昇格
- 新規の Google ユーザーは `organizer` / `APPROVED` で作られます（承認制ではありません）
- admin はワークショップの staff ではなく、閲覧・管理画面への到達特権だけを持ちます
- 権限は毎リクエスト DB から読むため、降格・停止はすぐ反映されます

安全策:
- 自分自身の権限・状態の変更と、自分自身の削除は 400
- 最後の有効な admin（停止中を除く）の降格・停止・削除は 409
- ワークショップを所有しているユーザー、作品があるユーザーの削除は 409（先に開催者を付け替えるか、停止にする）

API は `/api/admin/{stats,users,workshops,site-settings}` です（未ログイン 401、admin 以外 404）。サイト設定が空欄の項目は既定値を使い、ヘッダーのブランド表記（3DP Workshop）と MIT の表記は設定に関わらず表示されます。
