import fetch from 'node-fetch';

async function testLocalApi() {
  const emailText = \`Hi, please extract the parcel number, acreage, and zoning codes from this paragraph:
The property in question is identified as Parcel Number 8329-B in the Washington County registry. It covers approximately 42.5 acres of undeveloped land and is currently zoned A-20 for agricultural use.\`;

  console.log("Sending request to local API...");
  
  try {
    const response = await fetch('http://localhost:3000/api/assistant', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Make sure this matches the WEBHOOK_SECRET in your .env
        'Authorization': 'Bearer test-secret-token'
      },
      body: JSON.stringify({
        text: emailText
      })
    });

    const data = await response.json();
    console.log("\\nAPI Response Status:", response.status);
    console.log("\\nClaude's Reply:\\n", data.reply || data.error);
  } catch (error) {
    console.error("Test failed. Make sure the Next.js server is running (npm run dev).", error);
  }
}

testLocalApi();
