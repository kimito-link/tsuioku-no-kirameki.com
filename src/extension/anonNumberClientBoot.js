// anonNumberClientBoot.js — 匿名番号の台帳を読む係(anonNumberClient.js)を、各拡張文書で1行 import するだけで起動する。
//   chrome が無い文書(Web 版・テスト)では何もしない=予備のハッシュ番号のまま動く。
import { listenAnonNumberChanges, startAnonNumberClient } from './anonNumberClient.js';

listenAnonNumberChanges();
void startAnonNumberClient();
