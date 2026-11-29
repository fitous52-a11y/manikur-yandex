// Shared YDB driver for the Yandex Cloud Function runtime.
const { Driver, getCredentialsFromEnv } = require('ydb-sdk');
let driver;
let readyPromise;

async function getDriver() {
  if (!process.env.ENDPOINT || !process.env.DATABASE) {
    throw new Error('YDB configuration is missing');
  }
  if (!driver) {
    driver = new Driver({
      endpoint: process.env.ENDPOINT,
      database: process.env.DATABASE,
      authService: getCredentialsFromEnv(),
    });
    readyPromise = driver.ready(10000);
  }
  if (!(await readyPromise)) throw new Error('YDB driver did not become ready');
  return driver;
}

module.exports = { getDriver };
