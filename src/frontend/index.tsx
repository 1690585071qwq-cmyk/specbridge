import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Text } from '@forge/react';
import { makeInvoke } from '@forge/bridge';

type HelloWorldFunctions = {
  getText: (payload: { example: string }) => string;
};

const invoke = makeInvoke<HelloWorldFunctions>();

const App = () => {
  const [data, setData] = useState<string | null>(null);
  useEffect(() => {
    invoke('getText', { example: 'my-invoke-variable' }).then(setData);
  }, []);
  return (
    <>
      <Text>Hello world!</Text>
      <Text>{data ? data : 'Loading...'}</Text>
    </>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
