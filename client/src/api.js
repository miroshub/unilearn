// one helper for every call to our api so every call sends the token the same way

// biggest PDF the server accepts (checked in the browser just for clarity, the server checks it itself, 7.2.6)
export const MAX_PDF_BYTES = 10 * 1024 * 1024;

// turn a refused answer into an Error with the server's message (and its code, like "MFA_REQUIRED")
async function toError(response) {
  const answer = await response.json().catch(() => ({}));
  const error = new Error(answer.error || 'Something went wrong');
  error.code = answer.code;
  return error;
}

// call our api with the user's clerk token. returns the json answer or throws an Error with the server's message
// body can be a normal object (sent as json) or a FormData (a form with a file, sent as an upload)
export async function callApi(getToken, path, method = 'GET', body = undefined) {
  // security 7.1.3: we get a fresh token from clerk for every call and never store it (OWASP A07)
  const token = await getToken();
  const headers = { Authorization: `Bearer ${token}` };
  const isForm = body instanceof FormData;
  // for a FormData the browser sets the Content-Type itself (it has the form boundary in it)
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

// SHA-256 fingerprint of a file picked in the browser, as 64 hex characters (using the browser's built in web crypto)
// we compare it with the server receipt after an upload, it proves the server saved exactly this file
export async function sha256Of(file) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// turn base64 text into bytes because thats what web crypto works with
function base64ToBytes(base64) {
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

// security 7.3.8: the browser itself checks the unilearn RSA-PSS signature with the public key from the certificate (OWASP A08)
// only true if text is exactly what the unilearn private key signed, change one character and its false
export async function verifySignature(publicKeySpki, signature, text) {
  if (!signature) {
    return false;
  }
  const publicKey = await crypto.subtle.importKey('spki', base64ToBytes(publicKeySpki),
    { name: 'RSA-PSS', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify({ name: 'RSA-PSS', saltLength: 32 }, publicKey, base64ToBytes(signature),
    new TextEncoder().encode(text));
}

// make the browser save some bytes (a Blob) as a file with the given name
function saveBlob(blob, fileName) {
  // put the bytes in a temporary link in the browser and click it so the browser saves the file
  const fileUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = fileUrl;
  link.download = fileName;
  link.click();
  // free the memory a bit later once the download has started
  setTimeout(() => URL.revokeObjectURL(fileUrl), 1000);
}

// download a file from our api (with the token) and save it with the given name
export async function downloadFile(getToken, path, fileName) {
  const token = await getToken();
  const response = await fetch(path, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) {
    throw await toError(response);
  }
  saveBlob(await response.blob(), fileName);
}

// GDPR download my data: get everything the server has about this user and save it as a readable json file
export async function downloadMyData(getToken) {
  const data = await callApi(getToken, '/api/me/data');
  saveBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'my-unilearn-data.json');
}
