# Model photos

The on-model previews use the model photos in this folder, named `{id}.jpg`:

- `womenswear.jpg`
- `menswear.jpg`
- `woman_curvy.jpg`
- `woman_senior.jpg`
- `man_broad.jpg`
- `woman_deep.jpg`

A model is offered only while its photo is here. After adding, replacing or removing one, run
`npx tsx scripts/model-thumbnails.ts`: it checks the photo, writes `public/models/{id}.jpg` and
updates `AVAILABLE_MODEL_IDS` in `lib/shared/constants.ts`.

A photo must be:

- An AI-generated adult. Never a real person, and never a minor.
- Full body, facing the camera.
- Wearing plain, fitted clothing that does not compete with the garment.
- A JPEG file under 4 MB.
- A portrait, about 1600 px tall (at least 1100), with a plain light background and saved upright.

The app sends these photos to the try-on service with `consent: true`, which is only truthful when the model is not a real person. Make sure the license of the tool used to generate them allows this use.

While a file is missing or does not meet the size and format rules, the on-model step reports that it is not available and the server log says which file is wrong.
