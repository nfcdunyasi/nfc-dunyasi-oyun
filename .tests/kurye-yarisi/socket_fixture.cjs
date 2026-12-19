// Only for the local Socket.IO test process. Do not send statistics or fetch remote feeds.
const http = require('node:http');
const make = http.createServer;
http.createServer = app => {
  app.get('/kurye-test', (req,res)=>res.type('html').send(process.env.TEST_PAGE));
  app.use('/oyun',require('express').static(process.env.TEST_GAME));
  const server=make(app);
  const listen=server.listen.bind(server);
  server.listen=()=>listen(0,'127.0.0.1',()=>{
    console.log('LOCAL_PORT',server.address().port);
  });
  return server;
};
globalThis.fetch = async () => new Response(null,{status:404});
