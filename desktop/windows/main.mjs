import * as electron from 'electron';
import { startShell } from './shell.mjs';

startShell(electron).catch(error => {
  electron.dialog.showErrorBox('万象军团启动失败', error.message);
  electron.app.quit();
});
