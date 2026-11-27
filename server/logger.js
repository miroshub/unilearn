// prints one line for each event

// passwords and tokens are hidden before anything is logged
const SECRET_NAMES = /pass|token|secret|authorization|cookie|key|uri/i;

// hide secret values
function hideSecrets(details) {
  const safe = {};
  for (const [name, value] of Object.entries(details)) {
    if (SECRET_NAMES.test(name)) {
      safe[name] = '[hidden]';
    } else if (typeof value === 'string') {
      // hide the password in a connection string
      safe[name] = value.replace(/\/\/[^/\s@]+@/g, '//[hidden]@');
    } else {
      safe[name] = value;
    }
  }
  return safe;
}

// print one log line
function writeLog(level, message, details = {}) {
  const line = `${new Date().toISOString()} ${level} ${message} ${JSON.stringify(hideSecrets(details))}`;
  if (level === 'ERROR') {
    console.error(line);
  } else {
    console.log(line);
  }
}

// normal events
function logInfo(message, details) {
  writeLog('INFO', message, details);
}

// warnings for denied access and blocked requests to check every week
function logWarning(message, details) {
  writeLog('WARN', message, details);
}

// unexpected errors kept out of the user reply
function logError(message, details) {
  writeLog('ERROR', message, details);
}

module.exports = { logInfo, logWarning, logError, hideSecrets };
