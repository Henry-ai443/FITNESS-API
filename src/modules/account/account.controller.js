import * as accountService from './account.service.js';

const respond = (res, message, data, status = 200) => res.status(status).json({ success: true, message, data });

const register = async (req, res) => respond(res, 'Account registered successfully', await accountService.register(req.validatedBody), 201);
const login = async (req, res) => respond(res, 'Login successful', await accountService.login(req.validatedBody));
const logout = (req, res) => respond(res, 'Logged out successfully', null);
const forgotPassword = async (req, res) => respond(res, await accountService.forgotPassword(req.validatedBody.email), null);
const resetPassword = async (req, res) => {
    await accountService.resetPassword(req.params.token, req.validatedBody.password);
    respond(res, 'Password reset successfully', null);
};
const changePassword = async (req, res) => {
    await accountService.changePassword(req.account, req.validatedBody);
    respond(res, 'Password changed successfully', null);
};
const getMe = (req, res) => respond(res, 'Profile retrieved successfully', req.account.toSafeObject());
const patchMe = async (req, res) => respond(res, 'Profile updated successfully', await accountService.updateProfile(req.account, req.validatedBody));
const patchEmail = async (req, res) => respond(res, 'Email updated successfully', await accountService.changeEmail(req.account, req.validatedBody));
const uploadPhoto = async (req, res) => respond(res, 'Profile photo updated successfully', await accountService.uploadPhoto(req.account, req.file));
const deletePhoto = async (req, res) => respond(res, 'Profile photo deleted successfully', await accountService.deletePhoto(req.account));
const deleteMe = async (req, res) => {
    await accountService.deleteAccount(req.account, req.validatedBody.currentPassword);
    respond(res, 'Account deleted successfully', null);
};
const exportMe = async (req, res) => respond(res, 'Account data exported successfully', await accountService.exportAccount(req.account));

export { register, login, logout, forgotPassword, resetPassword, changePassword, getMe, patchMe, patchEmail, uploadPhoto, deletePhoto, deleteMe, exportMe };