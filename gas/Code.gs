/**
 * 業務マニュアル・手順書ポータル（GAS Webアプリ サーバ側基盤）
 * - Google Drive 原本参照（SSOT）
 * - スプレッドシートDB自動セットアップ
 * - ステップ手順書・ブロック配置保存
 * - HTML/CSS サニタイズ取込
 * - 画像アップロード（Drive保存）
 */

const PROP_DB_SHEET_ID = 'PORTAL_DB_SHEET_ID';
const PROP_IMAGE_FOLDER_ID = 'PORTAL_IMAGE_FOLDER_ID';
const PROP_STATE_FILE_ID = 'PORTAL_STATE_FILE_ID';
const PROP_EDITORS_LIST = 'PORTAL_EDITORS_LIST';
const FAVICON_URL = 'https://drive.google.com/uc?id=1yV7EbFUTBPhbJM94v5v3zYWDq-wQjxax&.png';
const SHEET_MANUALS = 'Manuals';
const SHEET_STEPS = 'Steps';
const SHEET_HTML = 'HtmlAssets';
const SHEET_EDITORS = 'Editors';
const SHEET_LOGS = 'AuditLogs';

/**
 * Webアプリ エントリーポイント
 */
function doGet() {
  const out = HtmlService.createTemplateFromFile('index')
    .evaluate()
    .setTitle('Manual_ | 業務マニュアルポータル')
    .setFaviconUrl(FAVICON_URL)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0');
  return out;
}

/**
 * 初回セットアップ：DBスプレッドシートと画像保存フォルダを自動生成
 */
function setupPortalResources() {
  const props = PropertiesService.getScriptProperties();
  let ssId = props.getProperty(PROP_DB_SHEET_ID);
  let ss;

  if (ssId) {
    ss = SpreadsheetApp.openById(ssId);
  } else {
    ss = SpreadsheetApp.create('業務マニュアルポータル_DB');
    ssId = ss.getId();
    props.setProperty(PROP_DB_SHEET_ID, ssId);
  }

  ensureSheet_(ss, SHEET_MANUALS, [
    'manual_id', 'title', 'category', 'doc_type', 'status',
    'drive_file_id', 'drive_url', 'drive_modified_at', 'synced_at',
    'summary_fact', 'owner_email', 'print_config_json', 'is_help_manual', 'updated_at'
  ]);
  ensureSheet_(ss, SHEET_STEPS, [
    'block_id', 'manual_id', 'sort_order', 'block_type', 'title',
    'body', 'image_file_id', 'layout_width', 'duration_min', 'meta_json', 'updated_at'
  ]);
  ensureSheet_(ss, SHEET_HTML, [
    'asset_id', 'manual_id', 'raw_drive_file_id', 'sanitized_html',
    'scoped_css', 'source_origin', 'updated_at'
  ]);
  ensureSheet_(ss, SHEET_EDITORS, [
    'email', 'role', 'memo', 'added_at'
  ]);
  ensureSheet_(ss, SHEET_LOGS, [
    'timestamp', 'user_email', 'action', 'target_id', 'detail'
  ]);

  // 実行者を初回編集者として自動登録
  const activeEmail = Session.getActiveUser().getEmail();
  if (activeEmail) {
    const edSheet = ss.getSheetByName(SHEET_EDITORS);
    if (edSheet.getLastRow() === 1) {
      edSheet.appendRow([activeEmail.toLowerCase(), 'admin', '初期管理者', new Date()]);
    }
    const propsEd = props.getProperty(PROP_EDITORS_LIST);
    if (!propsEd) {
      props.setProperty(PROP_EDITORS_LIST, JSON.stringify([activeEmail.toLowerCase()]));
    }
  }

  let folderId = props.getProperty(PROP_IMAGE_FOLDER_ID);
  let folder;
  if (!folderId) {
    folder = DriveApp.createFolder('業務マニュアルポータル_画像資産');
    folderId = folder.getId();
    props.setProperty(PROP_IMAGE_FOLDER_ID, folderId);
  } else {
    folder = DriveApp.getFolderById(folderId);
  }
  setSharedView_(folder);

  // ポータル全体のJSON状態保存先（ScriptProperties 9KB上限を回避）
  let stateFileId = props.getProperty(PROP_STATE_FILE_ID);
  if (!stateFileId) {
    const sf = folder.createFile('portal_state.json', '{}', MimeType.PLAIN_TEXT);
    stateFileId = sf.getId();
    props.setProperty(PROP_STATE_FILE_ID, stateFileId);
  }

  writeLog_('SETUP', ssId, '初期リソースを確認・作成しました');
  return {
    spreadsheetId: ssId,
    spreadsheetUrl: ss.getUrl(),
    imageFolderId: folderId,
    stateFileId: stateFileId
  };
}

/**
 * 現在のユーザーが編集権限を持つか判定＋保存先URL返却
 * 権限元は「管理スプレッドシートの共有（オーナー／編集者）」および「Editors シート」のみ
 */
function getCurrentUserPermission() {
  const email = (Session.getActiveUser().getEmail() || '').toLowerCase();
  const allowed = getAllowedEditors_();
  const isEditor = !!email && allowed.length > 0 && allowed.indexOf(email) >= 0;
  return {
    email: email,
    isEditor: isEditor,
    editorCount: allowed.length,
    links: getPortalResourceLinks()
  };
}

/**
 * 保存先Google Driveフォルダ・管理スプレッドシート・状態JSONのURLを返す
 */
function getPortalResourceLinks() {
  const props = PropertiesService.getScriptProperties();
  const ssId = props.getProperty(PROP_DB_SHEET_ID) || '';
  const folderId = props.getProperty(PROP_IMAGE_FOLDER_ID) || '';
  const stateFileId = props.getProperty(PROP_STATE_FILE_ID) || '';
  return {
    imageFolderId: folderId,
    imageFolderUrl: folderId ? 'https://drive.google.com/drive/folders/' + folderId : '',
    spreadsheetId: ssId,
    spreadsheetUrl: ssId ? 'https://docs.google.com/spreadsheets/d/' + ssId + '/edit' : '',
    stateFileId: stateFileId,
    stateFileUrl: stateFileId ? 'https://drive.google.com/file/d/' + stateFileId + '/view' : ''
  };
}

function assertEditor_() {
  const perm = getCurrentUserPermission();
  if (!perm.isEditor) {
    throw new Error('編集権限がありません（許可されたユーザーのみ実行できます）。');
  }
  return perm;
}

function getAllowedEditors_() {
  const props = PropertiesService.getScriptProperties();
  const ssId = props.getProperty(PROP_DB_SHEET_ID);
  const emails = {};
  const add = function (raw) {
    const e = String(raw || '').trim().toLowerCase();
    if (e) emails[e] = true;
  };

  if (ssId) {
    try {
      const ss = SpreadsheetApp.openById(ssId);
      // 1) スプレッドシート自体の共有権限（オーナー・編集者）
      try {
        const owner = ss.getOwner();
        if (owner) add(owner.getEmail());
      } catch (eOwner) {}
      try {
        ss.getEditors().forEach(function (u) {
          if (u) add(u.getEmail());
        });
      } catch (eEditors) {}
      // 2) Editors シートの行（個別追記用）
      const sheet = ss.getSheetByName(SHEET_EDITORS);
      if (sheet && sheet.getLastRow() > 1) {
        sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues()
          .forEach(function (r) { add(r[0]); });
      }
      const list = Object.keys(emails);
      if (list.length > 0) return list;
    } catch (e) {
      console.warn('getAllowedEditors_ spreadsheet failed:', e.message);
    }
  }

  // 初回セットアップ前のフォールバック
  try {
    return JSON.parse(props.getProperty(PROP_EDITORS_LIST) || '[]')
      .map(function (s) { return String(s || '').trim().toLowerCase(); })
      .filter(Boolean);
  } catch (e) {
    return [];
  }
}

/**
 * ポータル状態をGoogle Drive上のJSONファイルへ保存（9KB制限回避・特定ユーザーのみ）
 */
function savePortalSnapshot(jsonString) {
  assertEditor_();
  const props = PropertiesService.getScriptProperties();
  let stateFileId = props.getProperty(PROP_STATE_FILE_ID);
  if (!stateFileId) {
    const res = setupPortalResources();
    stateFileId = res.stateFileId;
  }
  const file = DriveApp.getFileById(stateFileId);
  file.setContent(String(jsonString || '{}'));
  writeLog_('SAVE_STATE', stateFileId, 'ポータルデータを保存');
  return { ok: true, stateFileId: stateFileId, savedAt: new Date().toISOString() };
}

/**
 * Google Drive上のJSONファイルからポータル状態を読込
 */
function loadPortalSnapshot() {
  const props = PropertiesService.getScriptProperties();
  const stateFileId = props.getProperty(PROP_STATE_FILE_ID);
  if (stateFileId) {
    try {
      const content = DriveApp.getFileById(stateFileId).getBlob().getDataAsString('UTF-8');
      if (content && content !== '{}') return content;
    } catch (e) {
      console.warn('loadPortalSnapshot Drive failed:', e.message);
    }
  }
  return props.getProperty('PORTAL_SNAPSHOT_JSON') || '';
}

/**
 * Google Drive URL またはファイルIDから原本メタデータを取得
 */
function fetchDriveFileMeta(urlOrId) {
  const fileId = extractDriveFileId_(urlOrId);
  if (!fileId) {
    throw new Error('有効なGoogle Drive URLまたはファイルIDを指定してください。');
  }
  const file = DriveApp.getFileById(fileId);
  const mime = file.getMimeType();
  return {
    fileId: file.getId(),
    name: file.getName(),
    url: file.getUrl(),
    mimeType: mime,
    docType: mapMimeToDocType_(mime),
    modifiedAt: Utilities.formatDate(file.getLastUpdated(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm')
  };
}

/**
 * 登録済み全原本ファイルの更新日時を同期チェック
 */
function syncAllDriveMetadata(fileIds) {
  const results = {};
  (fileIds || []).forEach(function (id) {
    if (!id) return;
    try {
      const f = DriveApp.getFileById(id);
      results[id] = {
        ok: true,
        modifiedAt: Utilities.formatDate(f.getLastUpdated(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm'),
        name: f.getName()
      };
    } catch (e) {
      results[id] = { ok: false, error: e.message };
    }
  });
  return {
    syncedAt: Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm'),
    results: results
  };
}

/**
 * 手順書ブロック画像を Google Drive に保存し、閲覧共有を設定してURLを返す
 */
function uploadStepImage(base64DataUrl, fileName) {
  assertEditor_();
  const props = PropertiesService.getScriptProperties();
  let folderId = props.getProperty(PROP_IMAGE_FOLDER_ID);
  if (!folderId) {
    const res = setupPortalResources();
    folderId = res.imageFolderId;
  }
  const folder = DriveApp.getFolderById(folderId);
  const match = String(base64DataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error('画像データの形式が不正です。');
  }
  const mimeType = match[1];
  const bytes = Utilities.base64Decode(match[2]);
  const safeName = String(fileName || ('step_' + Date.now() + '.jpg')).replace(/[^\w.\-\u3040-\u9fff]/g, '_');
  const blob = Utilities.newBlob(bytes, mimeType, safeName);
  const file = folder.createFile(blob);
  const shareMode = setSharedView_(file);
  writeLog_('UPLOAD_IMAGE', file.getId(), safeName + ' (' + shareMode + ')');
  return {
    fileId: file.getId(),
    url: file.getUrl(),
    folderUrl: 'https://drive.google.com/drive/folders/' + folderId,
    shareMode: shareMode,
    previewUrl: 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1200'
  };
}

/**
 * 組織内リンク閲覧（Workspace）、利用不可時はリンク閲覧へフォールバック
 */
function setSharedView_(driveItem) {
  try {
    driveItem.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW);
    return 'DOMAIN_WITH_LINK';
  } catch (e1) {
    try {
      driveItem.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      return 'ANYONE_WITH_LINK';
    } catch (e2) {
      return 'PRIVATE';
    }
  }
}

/**
 * サーバ側HTML/CSS簡易サニタイズ
 */
function sanitizeHtmlServer(rawHtml) {
  let clean = String(rawHtml || '');
  clean = clean.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  clean = clean.replace(/<(iframe|object|embed|form|meta|link|base)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  clean = clean.replace(/<(iframe|object|embed|input|meta|link|base)\b[^>]*\/?>/gi, '');
  clean = clean.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  clean = clean.replace(/(href|src)\s*=\s*(['"])\s*javascript:[\s\S]*?\2/gi, '$1="#"');
  return clean;
}

/* ===== 内部ユーティリティ ===== */
function ensureSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function writeLog_(action, targetId, detail) {
  try {
    const ssId = PropertiesService.getScriptProperties().getProperty(PROP_DB_SHEET_ID);
    if (!ssId) return;
    const sheet = SpreadsheetApp.openById(ssId).getSheetByName(SHEET_LOGS);
    if (!sheet) return;
    const user = Session.getActiveUser().getEmail() || 'unknown';
    sheet.appendRow([new Date(), user, action, targetId || '', detail || '']);
  } catch (e) {
    console.warn('writeLog_ failed:', e.message);
  }
}

function extractDriveFileId_(input) {
  const str = String(input || '').trim();
  const matchUrl = str.match(/\/d\/([a-zA-Z0-9_-]{15,})/) || str.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
  if (matchUrl) return matchUrl[1];
  if (/^[a-zA-Z0-9_-]{15,}$/.test(str)) return str;
  return '';
}

function mapMimeToDocType_(mime) {
  if (mime === 'application/vnd.google-apps.document') return 'drive_doc';
  if (mime === 'application/vnd.google-apps.spreadsheet') return 'drive_sheet';
  if (mime === 'application/pdf') return 'drive_pdf';
  if (mime.indexOf('wordprocessingml') >= 0) return 'drive_docx';
  if (mime === 'text/html' || mime === 'text/css') return 'html_css';
  return 'text_md';
}
