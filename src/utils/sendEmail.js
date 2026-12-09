import nodemailer from 'nodemailer';

const sendEmail = async ({ to, subject, text, html, fallbackLink }) => {
    const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM } = process.env;
    const configured = SMTP_HOST && SMTP_PORT && SMTP_USER && SMTP_PASS && EMAIL_FROM;

    if (!configured) {
        if (process.env.NODE_ENV === 'development') {
            console.info(`Password reset link for ${to}: ${fallbackLink}`);
            return;
        }
        throw new Error('SMTP email settings are not configured');
    }

    const transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port: Number(SMTP_PORT),
        secure: Number(SMTP_PORT) === 465,
        auth: { user: SMTP_USER, pass: SMTP_PASS },
    });

    await transporter.sendMail({ from: EMAIL_FROM, to, subject, text, html });
};

export default sendEmail;