import JSEncrypt from 'jsencrypt';

export interface KeyPair {
  publicKey: string;
  privateKey: string;
}

export const generateKeyPair = async (): Promise<KeyPair> => {
  const encrypt = new JSEncrypt({ default_key_size: '2048' });

  await new Promise<void>((resolve) => {
    encrypt.getKey(() => {
      resolve();
    });
  });

  return {
    publicKey: encrypt.getPublicKey(),
    privateKey: encrypt.getPrivateKey()
  };
};

export const encrypt = (data: string, publicKey: string): string | false => {
  const encryptor = new JSEncrypt();
  encryptor.setPublicKey(publicKey);
  return encryptor.encrypt(data);
};

export const decrypt = (encryptedData: string, privateKey: string): string | false => {
  const decryptor = new JSEncrypt();
  decryptor.setPrivateKey(privateKey);
  return decryptor.decrypt(encryptedData);
};
