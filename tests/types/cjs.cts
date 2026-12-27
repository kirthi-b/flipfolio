// The same entry points through "require" conditions (the .d.cts twins).
import flipfolio = require('flipfolio');
import element = require('flipfolio/element');
import react = require('flipfolio/react');
import vue = require('flipfolio/vue');

const handle: flipfolio.FolderGalleryHandle = flipfolio.createFolderGallery(document.body, {
  items: [{ label: 'One' }],
  folderPath: flipfolio.FOLDER_PATHS.right,
});
handle.next();
flipfolio.default(document.body);

const el: element.FolderGalleryElement = new (element.defineFolderGallery())();
el.next();
export const props: react.FolderGalleryProps = { items: [], grid: { gap: 8 } };
export const exposed = (x: vue.FolderGalleryExpose) => x.getMode();
