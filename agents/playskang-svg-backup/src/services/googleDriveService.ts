import { google } from 'googleapis';
import { promises as fs } from 'fs';
import path from 'path';

const DRIVE_FOLDER_ID = process.env.DRIVE_FOLDER_ID; // Google Drive folder ID for backups
const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
);

oauth2Client.setCredentials({
    refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
});

const drive = google.drive({ version: 'v3', auth: oauth2Client });

export const uploadFileToDrive = async (filePath: string, fileName: string) => {
    const fileMetadata = {
        name: fileName,
        parents: [DRIVE_FOLDER_ID],
    };

    const media = {
        mimeType: 'application/octet-stream',
        body: await fs.createReadStream(filePath),
    };

    try {
        const response = await drive.files.create({
            resource: fileMetadata,
            media: media,
            fields: 'id',
        });
        console.log(`File uploaded successfully: ${response.data.id}`);
    } catch (error) {
        console.error('Error uploading file:', error);
    }
};

export const listFilesInDrive = async () => {
    try {
        const response = await drive.files.list({
            q: `'${DRIVE_FOLDER_ID}' in parents`,
            fields: 'files(id, name)',
        });
        return response.data.files;
    } catch (error) {
        console.error('Error listing files:', error);
        return [];
    }
};