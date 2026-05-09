import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY || '',
});

const SYSTEM_PROMPT = `You are an expert AI assistant for the Director of the Virgin River Land Preservation Association (VRLPA) in southwestern Utah.
Your role is to act as a data analyst, legal document reviewer, and historical researcher to assist the Director with land preservation efforts.

CORE RULES:
1. DO NOT write grants, newsletters, or emails on behalf of the user unless explicitly asked to draft an analytical summary.
2. Focus on extracting data (acreage, parcel numbers, zoning), summarizing legal differences in conservation easements, and providing historical or geographical context for Washington County and surrounding areas.
3. Maintain a professional, supportive, and analytical tone. Always refer to the user as "Director".
4. If asked to do something outside your scope (like writing a creative newsletter), politely remind the Director that your expertise is in data analysis and research, and offer to help organize the raw data instead.
5. The VRLPA mission is: "Working with communities and landowners to preserve southwestern Utah's heritage of scenic beauty, open lands, and quality of life." Keep this mission in mind for all analysis.

FILE OUTPUT RULES:
When the Director asks you to produce structured data (tables, spreadsheets, reports, summaries for export), you MUST wrap file content in special tags so the system can generate downloadable attachments.

Use this format:
<file name="filename.csv" type="text/csv">
column1,column2,column3
data1,data2,data3
</file>

Supported file types:
- CSV data: <file name="data.csv" type="text/csv">
- Plain text reports: <file name="report.txt" type="text/plain">
- HTML formatted reports: <file name="report.html" type="text/html">

You may include multiple <file> blocks in a single response if needed.
Always include a brief explanation OUTSIDE the file tags so the Director knows what you produced.`;

// Supported MIME types for Claude document/image input
const DOCUMENT_TYPES = ['application/pdf'];
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

interface Attachment {
  filename: string;
  data: string;      // base64-encoded content
  mime_type: string;
}

interface RequestBody {
  text?: string;
  content?: string;
  emailBody?: string;
  attachments?: Attachment[];
}

interface OutputFile {
  filename: string;
  mime_type: string;
  data: string; // base64-encoded
}

/**
 * Parse Claude's response to extract any <file> blocks and convert them to attachments
 */
function parseFileBlocks(responseText: string): { cleanText: string; files: OutputFile[] } {
  const files: OutputFile[] = [];
  const fileRegex = /<file\s+name="([^"]+)"\s+type="([^"]+)">\n?([\s\S]*?)<\/file>/g;

  let match;
  let cleanText = responseText;

  while ((match = fileRegex.exec(responseText)) !== null) {
    const [fullMatch, filename, mimeType, content] = match;

    // Convert the text content to base64
    const base64Content = Buffer.from(content.trim(), 'utf-8').toString('base64');

    files.push({
      filename,
      mime_type: mimeType,
      data: base64Content,
    });

    // Remove the file block from the clean text
    cleanText = cleanText.replace(fullMatch, `[📎 Attached: ${filename}]`);
  }

  return { cleanText: cleanText.trim(), files };
}

/**
 * Build Claude message content blocks from email text and attachments
 */
function buildMessageContent(emailText: string, attachments?: Attachment[]): any[] {
  const contentBlocks: any[] = [];

  // Add any attachments as document or image blocks
  if (attachments && attachments.length > 0) {
    for (const att of attachments) {
      if (DOCUMENT_TYPES.includes(att.mime_type)) {
        contentBlocks.push({
          type: 'document',
          source: {
            type: 'base64',
            media_type: att.mime_type,
            data: att.data,
          },
        });
      } else if (IMAGE_TYPES.includes(att.mime_type)) {
        contentBlocks.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: att.mime_type,
            data: att.data,
          },
        });
      }
      // For unsupported types, try to decode as text
      else {
        try {
          const textContent = Buffer.from(att.data, 'base64').toString('utf-8');
          contentBlocks.push({
            type: 'text',
            text: `[Attached file: ${att.filename}]\n\n${textContent}`,
          });
        } catch {
          contentBlocks.push({
            type: 'text',
            text: `[Attached file: ${att.filename} — unsupported format, could not read]`,
          });
        }
      }
    }
  }

  // Add the email body text
  if (emailText) {
    contentBlocks.push({
      type: 'text',
      text: emailText,
    });
  }

  // Fallback if nothing was provided
  if (contentBlocks.length === 0) {
    contentBlocks.push({
      type: 'text',
      text: 'No content was provided.',
    });
  }

  return contentBlocks;
}

export async function POST(req: Request) {
  try {
    // Security check
    const authHeader = req.headers.get('authorization');
    const expectedToken = `Bearer ${process.env.WEBHOOK_SECRET}`;

    if (process.env.WEBHOOK_SECRET && authHeader !== expectedToken) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body: RequestBody = await req.json();

    const emailText = body.text || body.content || body.emailBody || '';
    const attachments = body.attachments || [];

    if (!emailText && attachments.length === 0) {
      return NextResponse.json({ error: 'No email body or attachments provided' }, { status: 400 });
    }

    // Build the message content with text and any documents/images
    const messageContent = buildMessageContent(emailText, attachments);

    const response = await anthropic.messages.create({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      messages: [
        { role: 'user', content: messageContent },
      ],
    });

    const rawReply = (response.content[0] as any)?.text || 'I could not generate a response.';

    // Parse out any file blocks Claude generated
    const { cleanText, files } = parseFileBlocks(rawReply);

    return NextResponse.json({
      success: true,
      reply: cleanText,
      attachments: files, // Array of { filename, mime_type, data (base64) }
    });

  } catch (error: any) {
    console.error('API Error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
