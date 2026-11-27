// one helper for every call to our api

// biggest PDF allowed and the server checks it again
export const MAX_PDF_BYTES = 10 * 1024 * 1024;

// turn a refusal into an error with the server message
async function toError(response) {
  const answer = await response.json().catch(() => ({}));
  const error = new Error(answer.error || 'Something went wrong');
  error.code = answer.code;
  return error;
}

// call our api with the user token and return the answer
export async function callApi(getToken, path, method = 'GET', body = undefined) {
  // get a fresh token from clerk every call and never store it
  const token = await getToken();
  const headers = { Authorization: `Bearer ${token}` };
  const isForm = body instanceof FormData;
  // the browser sets the type itself for uploads
  if (body !== undefined && !isForm) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined || isForm ? body : JSON.stringify(body),
  });
  if (!response.ok) {
    throw await toError(response);
  }
  return response.json();
}

// fingerprint of a file in the browser to compare with the server receipt
export async function sha256Of(file) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// turn base64 text into bytes
function base64ToBytes(base64) {
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

// the browser checks the signature itself and any change to the text makes it fail
export async function verifySignature(publicKeySpki, signature, text) {
  if (!signature) {
    return false;
  }
  const publicKey = await crypto.subtle.importKey('spki', base64ToBytes(publicKeySpki),
    { name: 'RSA-PSS', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify({ name: 'RSA-PSS', saltLength: 32 }, publicKey, base64ToBytes(signature),
    new TextEncoder().encode(text));
}

// make the browser save bytes as a file
function saveBlob(blob, fileName) {
  // click a temporary link so the browser saves the file
  const fileUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = fileUrl;
  link.download = fileName;
  link.click();
  // free the memory after the download starts
  setTimeout(() => URL.revokeObjectURL(fileUrl), 1000);
}

// download a file from our api
export async function downloadFile(getToken, path, fileName) {
  const token = await getToken();
  const response = await fetch(path, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) {
    throw await toError(response);
  }
  saveBlob(await response.blob(), fileName);
}

// download all the user data as a file
export async function downloadMyData(getToken) {
  const data = await callApi(getToken, '/api/me/data');
  saveBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'my-unilearn-data.json');
}
