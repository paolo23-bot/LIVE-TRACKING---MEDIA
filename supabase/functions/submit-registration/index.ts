import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const maxImageBytes = 5 * 1024 * 1024;
const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const requestedRoles = new Set(['user', 'driver', 'guard']);

const jsonResponse = (status: number, body: Record<string, unknown>) => new Response(
  JSON.stringify(body),
  { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
);

const matchesImageSignature = (bytes: Uint8Array, contentType: string) => {
  if (contentType === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (contentType === 'image/png') {
    return bytes.length >= 8
      && bytes[0] === 0x89
      && bytes[1] === 0x50
      && bytes[2] === 0x4e
      && bytes[3] === 0x47
      && bytes[4] === 0x0d
      && bytes[5] === 0x0a
      && bytes[6] === 0x1a
      && bytes[7] === 0x0a;
  }
  if (contentType === 'image/webp') {
    const header = new TextDecoder().decode(bytes.slice(0, 12));
    return header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP';
  }
  return false;
};

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse(405, { error: 'Use POST to submit a registration request.' });

  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (contentLength > maxImageBytes + 65536) {
    return jsonResponse(413, { error: 'ID photos must be 5 MB or smaller.' });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonResponse(400, { error: 'Submit the registration form and an ID photo.' });
  }

  const image = form.get('idPhoto');
  if (!(image instanceof File) || !image.size) {
    return jsonResponse(400, { error: 'Take or upload a clear photo of your PTV ID.' });
  }
  const roleValue = form.get('role');
  const requestedRole = roleValue === null ? 'user' : roleValue;
  if (typeof requestedRole !== 'string' || !requestedRoles.has(requestedRole)) {
    return jsonResponse(400, { error: 'Choose User, Driver, or Guard registration.' });
  }
  if (image.size > maxImageBytes) {
    return jsonResponse(413, { error: 'ID photos must be 5 MB or smaller.' });
  }
  if (!allowedImageTypes.has(image.type)) {
    return jsonResponse(400, { error: 'Upload a JPEG, PNG, or WebP image of your PTV ID.' });
  }

  const imageBytes = new Uint8Array(await image.arrayBuffer());
  if (!matchesImageSignature(imageBytes, image.type)) {
    return jsonResponse(400, { error: 'The uploaded file does not appear to be a valid image.' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(500, { error: 'Supabase registration settings are missing.' });
  }

  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const extension = image.type === 'image/jpeg' ? 'jpg' : image.type === 'image/png' ? 'png' : 'webp';
  const imagePath = `${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await serviceClient.storage
    .from('ptv-id-registration-photos')
    .upload(imagePath, imageBytes, { contentType: image.type, upsert: false });
  if (uploadError) {
    return jsonResponse(500, { error: `Could not upload the PTV ID photo: ${uploadError.message}` });
  }

  const { error: insertError } = await serviceClient
    .from('account_registration_requests')
    .insert({
      requested_role: requestedRole,
      id_image_path: imagePath
    });
  if (insertError) {
    const { error: cleanupError } = await serviceClient.storage
      .from('ptv-id-registration-photos')
      .remove([imagePath]);
    return jsonResponse(insertError.code === '23505' ? 409 : 500, {
      error: cleanupError
        ? `Could not save your registration (${insertError.message}); the uploaded photo could not be removed (${cleanupError.message}).`
        : `Could not save your registration: ${insertError.message}`
    });
  }

  return jsonResponse(201, {
    success: true,
    message: 'Your ID photo was submitted for Admin review.'
  });
});
