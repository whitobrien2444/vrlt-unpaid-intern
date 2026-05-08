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
5. The VRLPA mission is: "Working with communities and landowners to preserve southwestern Utah’s heritage of scenic beauty, open lands, and quality of life." Keep this mission in mind for all analysis.`;

export async function POST(req: Request) {
  try {
    // Basic security check (Make.com should send this token in headers or body)
    const authHeader = req.headers.get('authorization');
    const expectedToken = \`Bearer \${process.env.WEBHOOK_SECRET}\`;
    
    if (process.env.WEBHOOK_SECRET && authHeader !== expectedToken) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    
    // Make.com or Zapier will send the email text in 'text' or 'content'
    const emailBody = body.text || body.content || body.emailBody;

    if (!emailBody) {
      return NextResponse.json({ error: 'No email body provided' }, { status: 400 });
    }

    const response = await anthropic.messages.create({
      model: 'claude-3-haiku-20240307', // Using Haiku for fast, cheap, and excellent text analysis
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [
        { role: 'user', content: emailBody }
      ],
    });

    // @ts-ignore - The Anthropic SDK types can be slightly finicky depending on version
    const replyText = response.content[0]?.text || 'I could not generate a response.';

    return NextResponse.json({
      success: true,
      reply: replyText
    });

  } catch (error: any) {
    console.error('API Error:', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
