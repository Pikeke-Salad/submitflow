import nodemailer from 'nodemailer';
import { ENV, HAS_SMTP } from './env.js';

// 发信通道：配置了 SMTP_* 就用真实邮箱；否则自动用 Ethereal 测试邮箱，
// 邮件不会真正送达，但控制台会打印一条「预览链接」，点开即可看到邮件内容（含验证码）。
let transportP = null;
let usingTest = false;

async function getTransport() {
  if (transportP) return transportP;
  if (HAS_SMTP) {
    const secure = ENV.SMTP_SECURE !== undefined ? ENV.SMTP_SECURE : ENV.SMTP_PORT === 465;
    transportP = Promise.resolve(nodemailer.createTransport({
      host: ENV.SMTP_HOST, port: ENV.SMTP_PORT, secure,
      auth: { user: ENV.SMTP_USER, pass: ENV.SMTP_PASS },
    }));
  } else {
    usingTest = true;
    transportP = nodemailer.createTestAccount().then((acct) => {
      console.log(`\n  ✉  未配置 SMTP：启用测试邮箱(Ethereal)，邮件不真正送达，控制台会打印预览链接。`);
      console.log(`     如需真实发信，请在 .env 填 SMTP_HOST / SMTP_USER / SMTP_PASS / MAIL_FROM。\n`);
      return nodemailer.createTransport({
        host: 'smtp.ethereal.email', port: 587, secure: false,
        auth: { user: acct.user, pass: acct.pass },
      });
    });
  }
  return transportP;
}

const FROM = () => ENV.MAIL_FROM || ENV.SMTP_USER || '投稿管家 SubmitFlow <no-reply@submitflow.local>';

async function send(to, subject, html, text) {
  const tx = await getTransport();
  const info = await tx.sendMail({ from: FROM(), to, subject, html, text: text || html.replace(/<[^>]+>/g, '') });
  const preview = usingTest ? nodemailer.getTestMessageUrl(info) : null;
  if (preview) console.log(`  ✉  已发往 ${to} 「${subject}」→ 预览：${preview}`);
  else console.log(`  ✉  已发往 ${to} 「${subject}」`);
  return { id: info.messageId, preview };
}

const shell = (title, body) => `
  <div style="max-width:520px;margin:0 auto;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1a1a2e;">
    <div style="font-size:20px;font-weight:700;margin-bottom:4px;">🎯 投稿管家 <span style="color:#6c5ce7;">SubmitFlow</span></div>
    <div style="color:#888;font-size:13px;margin-bottom:20px;">设计比赛投递自动化</div>
    <h2 style="font-size:18px;margin:0 0 12px;">${title}</h2>
    ${body}
    <hr style="border:none;border-top:1px solid #eee;margin:24px 0;">
    <div style="color:#aaa;font-size:12px;">本邮件由系统自动发送，请勿直接回复。</div>
  </div>`;

export function sendVerificationCode(to, code) {
  const html = shell('邮箱验证码', `
    <p style="font-size:14px;line-height:1.7;">你正在注册投稿管家账号，验证码如下，<b>10 分钟内</b>有效：</p>
    <div style="font-size:34px;font-weight:800;letter-spacing:8px;color:#6c5ce7;background:#f4f2ff;border-radius:12px;text-align:center;padding:18px 0;margin:16px 0;">${code}</div>
    <p style="font-size:13px;color:#888;">若非本人操作，请忽略本邮件。</p>`);
  return send(to, `【投稿管家】验证码 ${code}`, html);
}

export function sendWelcome(to, username) {
  const html = shell('注册成功 🎉', `
    <p style="font-size:14px;line-height:1.7;">${username ? `<b>${username}</b>，` : ''}欢迎加入投稿管家！你的账号已创建成功。</p>
    <p style="font-size:14px;line-height:1.7;">现在你可以：上传作品到<b>专属作品库</b> → 自动匹配合适的设计比赛 → 一键生成投递包并投递。</p>
    <p style="font-size:13px;color:#888;">祝你多多斩获奖项 🏆</p>`);
  return send(to, '【投稿管家】注册成功，欢迎加入！', html);
}
