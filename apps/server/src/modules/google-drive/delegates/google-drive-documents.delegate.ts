import * as mammoth from 'mammoth';
import { BadRequestException, Logger } from '@nestjs/common';
import sanitizeHtml from 'sanitize-html';
import { GoogleDriveConnector } from '../../../core/connectors/implementations/google-drive.connector';
import { providerFailure, readProviderFailureBody } from '../../../core/connectors/provider-failure';
import { DOCX_MIME, GDOC_MIME, RICH_HTML_SANITIZE_OPTIONS, type DriveFile } from '../google-drive.service';

export interface GoogleDriveDocumentsHost {
  getValidAccessToken(businessId: string): Promise<string>;
  readonly logger: Logger;
  readonly driveConnector?: GoogleDriveConnector;
  sanitizeDriveFileId(fileId: string): string;
  getFile(businessId: string, fileId: string): Promise<DriveFile>;
}

export class GoogleDriveDocumentsDelegate {
  constructor(private readonly host: GoogleDriveDocumentsHost) {}

  /**
   * Upload a binary file (e.g. PDF, image) to Google Drive.
   */
  async uploadFileToDrive(
    businessId: string,
    filename: string,
    mimeType: string,
    buffer: Buffer,
    parentId?: string,
  ): Promise<{ fileId: string; webViewLink: string; webContentLink: string }> {
    const accessToken = await this.host.getValidAccessToken(businessId);

    const metadata = {
      name: filename,
      mimeType,
      ...(parentId ? { parents: [parentId] } : {}),
    };

    const boundary = '-----keyflowos_file_boundary';
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`),
      buffer,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const res = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink,webContentLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      },
    );

    if (!res.ok) {
      const err = await res.text();
      this.host.logger.error('Failed to upload file to Drive', err);
      throw providerFailure('drive', res.status, err, 'Failed to upload file to Google Drive');
    }

    const file = await res.json();
    this.host.logger.log(`File "${filename}" uploaded to Drive as ${file.id}`);

    this.host.driveConnector?.emitFileUploaded(businessId, {
      fileName: filename,
      mimeType,
      url: file.webViewLink,
      externalId: file.id,
    }).catch((e) => this.host.logger.warn(`Drive connector event emission failed: ${e.message}`));

    return { fileId: file.id, webViewLink: file.webViewLink, webContentLink: file.webContentLink };
  }

  /**
   * Save an arbitrary HTML document as a Google Doc in Drive.
   * Useful for invoices, quotes, and other rendered HTML documents.
   */
  async saveHtmlDocumentToDrive(
    businessId: string,
    filename: string,
    htmlContent: string,
    parentId?: string,
  ): Promise<{ fileId: string; webViewLink: string }> {
    const accessToken = await this.host.getValidAccessToken(businessId);

    const metadata = {
      name: filename,
      mimeType: 'application/vnd.google-apps.document',
      ...(parentId ? { parents: [parentId] } : {}),
    };

    const boundary = '-----keyflowos_multipart_boundary';
    const body = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      JSON.stringify(metadata),
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      '',
      htmlContent,
      `--${boundary}--`,
    ].join('\r\n');

    const res = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      },
    );

    if (!res.ok) {
      const err = await res.text();
      this.host.logger.error('Failed to save HTML document to Drive', err);
      throw providerFailure('drive', res.status, err, 'Failed to save document to Google Drive');
    }

    const file = await res.json();
    this.host.logger.log(`HTML document "${filename}" saved to Drive as ${file.id}`);

    this.host.driveConnector?.emitFileUploaded(businessId, {
      fileName: filename,
      mimeType: 'application/vnd.google-apps.document',
      url: file.webViewLink,
      externalId: file.id,
    }).catch((e) => this.host.logger.warn(`Drive connector event emission failed: ${e.message}`));

    return { fileId: file.id, webViewLink: file.webViewLink };
  }

  async saveDocumentToDrive(
    businessId: string,
    document: {
      title: string;
      sections: Array<{ sectionName: string; content: string; contentFormat?: string }>;
      documentType: string;
      category: string;
      version: number;
    },
  ): Promise<{ fileId: string; webViewLink: string }> {
    const accessToken = await this.host.getValidAccessToken(businessId);

    const htmlContent = this.buildDocumentHtml(document);

    const metadata = {
      name: `${document.title} (v${document.version})`,
      mimeType: 'application/vnd.google-apps.document',
      description: `${document.category} — ${document.documentType} | Generated by KeyflowOS`,
    };

    const boundary = '-----keyflowos_multipart_boundary';
    const body = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      JSON.stringify(metadata),
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      '',
      htmlContent,
      `--${boundary}--`,
    ].join('\r\n');

    const res = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      },
    );

    if (!res.ok) {
      const err = await res.text();
      this.host.logger.error('Failed to save document to Drive', err);
      throw providerFailure('drive', res.status, err, 'Failed to save document to Google Drive');
    }

    const file = await res.json();
    this.host.logger.log(`Document "${document.title}" saved to Drive as ${file.id}`);

    this.host.driveConnector?.emitFileUploaded(businessId, {
      fileName: `${document.title} (v${document.version})`,
      mimeType: 'application/vnd.google-apps.document',
      url: file.webViewLink,
      externalId: file.id,
    }).catch((e) => this.host.logger.warn(`Drive connector event emission failed: ${e.message}`));

    return { fileId: file.id, webViewLink: file.webViewLink };
  }

  buildDocumentHtml(document: {
    title: string;
    sections: Array<{ sectionName: string; content: string; contentFormat?: string }>;
    documentType: string;
    category: string;
    version: number;
  }): string {
    const sectionsHtml = document.sections
      .map((s) => {
        const isHtml = s.contentFormat === 'HTML';
        const body = isHtml
          ? `<div style="line-height:1.7;color:#444;">${this.sanitizeRichHtml(s.content)}</div>`
          : `<div style="white-space:pre-wrap;line-height:1.7;color:#444;">${this.escapeHtml(s.content)}</div>`;
        return `<h2 style="color:#333;border-bottom:1px solid #e5e5e5;padding-bottom:8px;margin-top:28px;">${this.escapeHtml(s.sectionName)}</h2>\n${body}`;
      })
      .join('\n');

    return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>${this.escapeHtml(document.title)}</title></head>
<body style="font-family:'Google Sans',Arial,sans-serif;max-width:800px;margin:0 auto;padding:40px 24px;color:#333;">
  <div style="margin-bottom:32px;">
    <h1 style="margin:0 0 8px 0;font-size:28px;color:#111;">${this.escapeHtml(document.title)}</h1>
    <p style="margin:0;font-size:13px;color:#888;">${this.escapeHtml(document.category)} · ${this.escapeHtml(document.documentType)} · Version ${document.version}</p>
    <p style="margin:4px 0 0 0;font-size:12px;color:#aaa;">Generated by KeyflowOS · ${new Date().toLocaleDateString('en-TT', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
  </div>
  ${sectionsHtml}
  <div style="margin-top:40px;padding-top:16px;border-top:2px solid #e5e5e5;font-size:11px;color:#aaa;text-align:center;">
    This document was generated by KeyflowOS Business Documentation Engine
  </div>
</body>
</html>`;
  }

  sanitizeRichHtml(html: string): string {
    return sanitizeHtml(html || '', RICH_HTML_SANITIZE_OPTIONS);
  }

  escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * Fetch a Drive file's content as HTML (or text). For Google Docs, uses
   * the export API to get HTML. For text/html and text/plain files we
   * download via alt=media. For .docx (Word) files we download the binary
   * via alt=media and convert to HTML with `mammoth`.
   */
  /**
   * Download a binary file (PDF, image, etc.) from Drive and return as base64.
   */
  async downloadBinary(
    businessId: string,
    fileId: string,
  ): Promise<{ base64: string; mimeType: string; name: string }> {
    const safeFileId = this.host.sanitizeDriveFileId(fileId);
    const accessToken = await this.host.getValidAccessToken(businessId);
    const meta = await this.host.getFile(businessId, fileId);

    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${safeFileId}?alt=media`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) {
      const err = await res.text();
      this.host.logger.error('Failed to download Drive binary', err);
      throw providerFailure('drive', res.status, err, 'Failed to download file from Drive');
    }
    const arrayBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const base64 = buffer.toString('base64');
    return { base64, mimeType: meta.mimeType, name: meta.name };
  }

  async getFileContent(
    businessId: string,
    fileId: string,
  ): Promise<{ html: string; mimeType: string; name: string }> {
    const safeFileId = this.host.sanitizeDriveFileId(fileId);
    const accessToken = await this.host.getValidAccessToken(businessId);

    const meta = await this.host.getFile(businessId, fileId);
    const mimeType = meta.mimeType;

    if (mimeType === 'application/vnd.google-apps.document') {
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${safeFileId}/export?mimeType=text/html`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!res.ok) {
        const err = await res.text();
        this.host.logger.error('Failed to export Google Doc', err);
        throw providerFailure('drive', res.status, err, 'Failed to load Google Doc contents');
      }
      const html = await res.text();
      return { html, mimeType, name: meta.name };
    }

    if (mimeType === 'text/html' || mimeType === 'text/plain') {
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${safeFileId}?alt=media`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!res.ok) {
        throw providerFailure('drive', res.status, await readProviderFailureBody(res), 'Failed to download Drive file');
      }
      const body = await res.text();
      const html =
        mimeType === 'text/plain'
          ? `<div style="white-space:pre-wrap;">${this.escapeHtml(body)}</div>`
          : body;
      return { html, mimeType, name: meta.name };
    }

    if (mimeType === DOCX_MIME) {
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${safeFileId}?alt=media`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!res.ok) {
        const err = await res.text();
        this.host.logger.error('Failed to download .docx file', err);
        throw providerFailure('drive', res.status, err, 'Failed to download Word document');
      }
      const arrayBuf = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      try {
        const result = await mammoth.convertToHtml({ buffer });
        const body = result.value || '';
        const html = `<div class="docx-body">${body}</div>`;
        if (result.messages?.length) {
          this.host.logger.debug(
            `mammoth conversion notes for ${fileId}: ${result.messages
              .slice(0, 5)
              .map((m) => m.message)
              .join('; ')}`,
          );
        }
        return { html, mimeType, name: meta.name };
      } catch (err: any) {
        this.host.logger.error('Failed to convert .docx with mammoth', err as Error);
        throw new BadRequestException(
          'Could not read this Word document. It may be password-protected or corrupted.',
        );
      }
    }

    throw new BadRequestException(
      `Unsupported file type for editing: ${mimeType}. Only Google Docs, HTML, and text files can be opened in the editor.`,
    );
  }

  /**
   * Write a new HTML body back to an existing Drive file. For Google Docs we
   * upload as text/html and Drive performs the server-side conversion.
   */
  async updateFileContent(
    businessId: string,
    fileId: string,
    html: string,
  ): Promise<{ fileId: string; webViewLink?: string; modifiedTime?: string }> {
    const safeFileId = this.host.sanitizeDriveFileId(fileId);
    const accessToken = await this.host.getValidAccessToken(businessId);

    const meta = await this.host.getFile(businessId, fileId);
    const targetMime = meta.mimeType;

    // .docx: re-upload as HTML and ask Drive to convert the file in place to
    // a native Google Doc. This "upgrades" the file so subsequent edits
    // round-trip cleanly through the Google Docs export pipeline.
    if (targetMime === DOCX_MIME) {
      const boundary = '-----keyflowos_docx_upgrade_boundary';
      const metadata = { mimeType: GDOC_MIME };
      const multipart = [
        `--${boundary}`,
        'Content-Type: application/json; charset=UTF-8',
        '',
        JSON.stringify(metadata),
        `--${boundary}`,
        'Content-Type: text/html; charset=UTF-8',
        '',
        html,
        `--${boundary}--`,
      ].join('\r\n');

      const upgradeRes = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${safeFileId}?uploadType=multipart&fields=id,webViewLink,modifiedTime,mimeType`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
          },
          body: multipart,
        },
      );

      if (!upgradeRes.ok) {
        const err = await upgradeRes.text();
        this.host.logger.error('Failed to upgrade .docx to Google Doc', err);
        throw providerFailure('drive', upgradeRes.status, err, 'Failed to save Word document changes back to Google Drive');
      }

      const data = await upgradeRes.json();
      return {
        fileId: data.id || fileId,
        webViewLink: data.webViewLink,
        modifiedTime: data.modifiedTime,
      };
    }

    // Google Docs: send as text/html and Drive will convert.
    // text/html and text/plain: send as-is.
    const uploadMime =
      targetMime === GDOC_MIME
        ? 'text/html'
        : targetMime === 'text/plain'
          ? 'text/plain'
          : 'text/html';

    const body =
      uploadMime === 'text/plain'
        ? this.htmlToPlainText(html)
        : html;

    const res = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${safeFileId}?uploadType=media&fields=id,webViewLink,modifiedTime`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': uploadMime,
        },
        body,
      },
    );

    if (!res.ok) {
      const err = await res.text();
      this.host.logger.error('Failed to update Drive file content', err);
      throw providerFailure('drive', res.status, err, 'Failed to save changes back to Google Drive');
    }

    const data = await res.json();
    return {
      fileId: data.id || fileId,
      webViewLink: data.webViewLink,
      modifiedTime: data.modifiedTime,
    };
  }

  stripHtmlBlockTag(html: string, tagName: string): string {
    const lower = html.toLowerCase();
    const openToken = `<${tagName}`;
    const closeToken = `</${tagName}>`;
    let out = '';
    let i = 0;
    while (i < html.length) {
      const start = lower.indexOf(openToken, i);
      if (start === -1) {
        out += html.slice(i);
        break;
      }
      const end = lower.indexOf(closeToken, start + openToken.length);
      if (end === -1) {
        out += html.slice(i);
        break;
      }
      out += html.slice(i, start);
      i = end + closeToken.length;
    }
    return out;
  }

  stripRemainingHtmlTags(raw: string): string {
    let out = '';
    let i = 0;
    while (i < raw.length) {
      const lt = raw.indexOf('<', i);
      if (lt === -1) {
        out += raw.slice(i);
        break;
      }
      const gt = raw.indexOf('>', lt + 1);
      if (gt === -1) {
        out += raw.slice(i);
        break;
      }
      if (gt === lt + 1) {
        out += '<>';
        i = gt + 1;
        continue;
      }
      out += raw.slice(i, lt);
      i = gt + 1;
    }
    return out;
  }

  htmlToPlainText(html: string): string {
    const withoutBlocks = this.stripHtmlBlockTag(
      this.stripHtmlBlockTag(html, 'style'),
      'script',
    )
      .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
      .replace(/<br\s*\/?>(?!\n)/gi, '\n');

    const entityMap: Record<string, string> = {
      '&nbsp;': ' ',
      '&amp;': '&',
      '&lt;': '<',
      '&gt;': '>',
      '&quot;': '"',
    };

    return this.stripRemainingHtmlTags(withoutBlocks)
      .replace(/&(?:nbsp|amp|lt|gt|quot);/g, (m) => entityMap[m] ?? m)
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  getEmbedUrl(fileId: string, mimeType: string): string {
    const safeFileId = this.host.sanitizeDriveFileId(fileId);
    if (mimeType === 'application/vnd.google-apps.document') {
      return `https://docs.google.com/document/d/${safeFileId}/preview`;
    } else if (mimeType === 'application/vnd.google-apps.spreadsheet') {
      return `https://docs.google.com/spreadsheets/d/${safeFileId}/preview`;
    } else if (mimeType === 'application/vnd.google-apps.presentation') {
      return `https://docs.google.com/presentation/d/${safeFileId}/preview`;
    } else {
      return `https://drive.google.com/file/d/${safeFileId}/preview`;
    }
  }
}
