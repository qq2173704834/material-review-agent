import { ExamAssistantWidget } from "@/components/exam-assistant-widget";
import { isLegacyTestMode } from "@/lib/server/access-config";
import "@/app/globals.css";
import "@/app/study-controls.css";

import type { Metadata } from "next";
import type { ReactElement, ReactNode } from "react";
import Link from "next/link";

export const metadata: Metadata = {
  title: { default: "考试与学习", template: "%s · 考试与学习" },
  description: "由具体通知与项目要求驱动的通用考试与学习。",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }): ReactElement {
  return (
    <html lang="zh-CN">
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){if(!Array.prototype.at)Object.defineProperty(Array.prototype,'at',{value:function(n){n=n<0?this.length+Math.ceil(n):Math.floor(n);return this[n<0||n>=this.length?this.length:n]},configurable:true,writable:true});if(!Array.prototype.toSorted)Object.defineProperty(Array.prototype,'toSorted',{value:function(compare){return this.slice().sort(compare)},configurable:true,writable:true});if(!Object.hasOwn)Object.defineProperty(Object,'hasOwn',{value:function(o,p){return Object.prototype.hasOwnProperty.call(o,p)},configurable:true,writable:true});var ua=navigator.userAgent;var old=false;var m;if((m=ua.match(/(?:Chrome|Chromium)\\/(\\d+)/))&&parseInt(m[1],10)<86)old=true;if((m=ua.match(/(?:Edg|Edge)\\/(\\d+)/))&&parseInt(m[1],10)<86)old=true;if((m=ua.match(/Firefox\\/(\\d+)/))&&parseInt(m[1],10)<78)old=true;if((m=ua.match(/Version\\/(\\d+)(?:\\.\\d+)?[^\\n]*Safari/))&&parseInt(m[1],10)<15)old=true;if(old){var bar=document.createElement('div');bar.id='legacy-browser-notice';bar.setAttribute('role','status');bar.style.cssText='position:relative;z-index:1000;padding:10px 16px;background:#fff4d6;color:#513b00;text-align:center;font:14px/1.5 Arial,sans-serif;border-bottom:1px solid #e7ca75';var text=document.createElement('span');text.appendChild(document.createTextNode('当前浏览器版本较旧，部分功能可能无法使用，建议使用新版 Chrome 或 Edge'));var close=document.createElement('button');close.type='button';close.appendChild(document.createTextNode('关闭'));close.setAttribute('aria-label','关闭浏览器版本提示');close.style.cssText='margin-left:12px;border:0;background:transparent;color:inherit;text-decoration:underline;cursor:pointer;font:inherit';close.onclick=function(){if(bar.parentNode)bar.parentNode.removeChild(bar)};bar.appendChild(text);bar.appendChild(close);window.addEventListener('load',function(){document.body.insertBefore(bar,document.body.firstChild)})}})();`,
          }}
        />
        {children}
        {!isLegacyTestMode() && <ExamAssistantWidget />}
        {!isLegacyTestMode() && (
          <footer className="border-t border-border bg-card px-4 py-4 text-center text-xs text-muted-foreground">
            <Link className="underline underline-offset-4" href="/about/judges">
              项目介绍与国赛评审导览
            </Link>
          </footer>
        )}
      </body>
    </html>
  );
}
