// app logger: prints one line for each event. render keeps these lines as the app log

// security 7.6.6: logs never have passwords or tokens in them (OWASP A09)
// any detail with a name that looks secret gets replaced before its printed
const SECRET_NAMES = /pass|token|secret|authorization|cookie|key|uri/i;

// replace secret values in a details object with "[hidden]"
function hideSecrets(details) {
  const safe = {};
  for (const [name, value] of Object.entries(details)) {
    if (SECRET_NAMES.test(name)) {
      safe[name] = '[hidden]';
    } else if (typeof value === 'string') {
      // hide the "user:password@" part of any connection string
      safe[name] = value.replace(/\/\/[^/\s@]+@/g, '//[hidden]@');
    } else {
      safe[name] = value;
    }
  }
  return safe;
}

// print one log line: time, level, message and the cleaned details
function writeLog(level, message, details = {}) {
  const line = `${new Date().toISOString()} ${level} ${message} ${JSON.stringify(hideSecrets(details))}`;
  if (level === 'ERROR') {
    console.error(line);
  } else {
    console.log(line);
  }
}

// normal events, like "server started"
function logInfo(message, details) {
  writeLog('INFO', message, details);
}

// security 7.6.2: app log for denied access and blocked requests (OWASP A09)
// these WARN lines (and the ERROR lines) are the ones to check every week in the render logs
function logWarning(message, details) {
  writeLog('WARN', message, details);
}

// unexpected errors, the full details are kept out of the reply the user gets
function logError(message, details) {
  writeLog('ERROR', message, details);
}

module.exports = { logInfo, logWarning, logError, hideSecrets };
