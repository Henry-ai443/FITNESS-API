import { registerAccountCleanup } from '../account/accountCleanup.js';
import BodyMeasurement from './measurement.model.js';
import ProgressPhoto from './progressPhoto.model.js';
import { deleteProgressPhotoAsset } from './measurement.service.js';

const cleanup = async (accountId) => {
    const photos = await ProgressPhoto.find({ account: accountId }).select('image.publicId').lean();
    await BodyMeasurement.deleteMany({ account: accountId });
    await ProgressPhoto.deleteMany({ account: accountId });

    await Promise.all(photos.map(async (photo) => {
        if (!photo.image?.publicId) return;
        await deleteProgressPhotoAsset(accountId, photo.image.publicId, 'measurement_cleanup_photo_failed');
    }));
};

registerAccountCleanup('measurement_cleanup', cleanup);

export default cleanup;
